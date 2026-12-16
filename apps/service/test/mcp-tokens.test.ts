import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { loadConfig } from '../src/config'
import { openDatabase } from '../src/database'
import {
  MCP_DEFAULT_EXPIRY_DAYS,
  MCP_GRANTABLE_SCOPES,
  MCP_MAX_EXPIRY_DAYS,
  McpTokenService,
  hashMcpTokenSecret,
  normalizeMcpScopes,
  parseMcpToken,
} from '../src/mcp-tokens'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PEPPER = 'mcp-test-pepper-0123456789abcdefghijklmnopqrstuvwxyz'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext, extraEnv: NodeJS.ProcessEnv = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-mcp-'))
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PASSWORD),
    ...extraEnv,
  }
  const app = await buildApp(env)
  t.after(async () => {
    await app.close().catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, env }
}

async function login(app: FastifyInstance) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(response.statusCode, 200, response.body)
  const raw = response.headers['set-cookie']
  const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((value) => value.split(';', 1)[0] ?? '')
  return { cookie: cookies.join('; '), csrfToken: response.json().csrfToken as string }
}

function adminHeaders(auth: { cookie: string; csrfToken: string }, json = false) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    ...(json ? { 'x-csrf-token': auth.csrfToken, 'content-type': 'application/json' } : {}),
  }
}

function writeHeaders(auth: { cookie: string; csrfToken: string }) {
  return adminHeaders(auth, true)
}

function csrfHeaders(auth: { cookie: string; csrfToken: string }) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
  }
}

test('MCP config defaults off and validates enabled flag, pepper and origin', () => {
  const defaults = loadConfig({})
  assert.equal(defaults.mcpEnabled, false)
  assert.equal(defaults.mcpTokenPepper, null)
  assert.equal(defaults.mcpOrigin, null)

  assert.throws(() => loadConfig({ NORTHFRAME_MCP_ENABLED: 'true' }), /PEPPER/)
  assert.throws(() => loadConfig({ NORTHFRAME_MCP_TOKEN_PEPPER: 'too-short' }), /32-512/)
  const enabled = loadConfig({
    NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example.com',
    NORTHFRAME_MCP_ENABLED: 'true',
    NORTHFRAME_MCP_TOKEN_PEPPER: 'p'.repeat(32),
    NORTHFRAME_MCP_ORIGIN: 'https://mcp.example.com',
    NODE_ENV: 'production',
  })
  assert.equal(enabled.mcpEnabled, true)
  assert.equal(enabled.mcpTokenPepper, 'p'.repeat(32))
  assert.equal(enabled.mcpOrigin, 'https://mcp.example.com')
  assert.equal(enabled.allowedHosts.has('mcp.example.com'), true)
  assert.throws(() => loadConfig({
    NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example.com',
    NORTHFRAME_MCP_ORIGIN: 'http://mcp.example.com',
    NODE_ENV: 'production',
  }), /HTTPS/)
  assert.throws(() => loadConfig({
    NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example.com',
    NORTHFRAME_MCP_ORIGIN: 'https://blog.example.com',
  }), /different hostnames/)
  assert.throws(() => loadConfig({
    NORTHFRAME_MCP_ORIGIN: 'https://user:pass@mcp.example.com',
  }), /credentials/)
})

test('admin MCP token lifecycle stores only keyed hashes and audits without secrets', async (t) => {
  const { app, root } = await service(t, {
    NORTHFRAME_MCP_TOKEN_PEPPER: PEPPER,
  })
  const auth = await login(app)

  const account = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.deepEqual(account.json().mcp, { enabled: false, status: 'ready' })

  const initial = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(initial.statusCode, 200, initial.body)
  assert.match(String(initial.headers['cache-control']), /no-store/)
  assert.deepEqual(initial.json(), { enabled: false, tokenPepperConfigured: true, tokens: [] })

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)
  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)

  const create = (payload: Record<string, unknown>, headers = writeHeaders(auth)) => app.inject({
    method: 'POST',
    url: '/api/v1/admin/mcp/tokens',
    headers,
    payload,
  })
  assert.equal((await create({ label: 'no csrf', scopes: ['public:read'] }, adminHeaders(auth))).statusCode, 403)
  assert.equal((await create({ label: '', scopes: ['public:read'] })).statusCode, 400)
  assert.equal((await create({ label: 'empty scope', scopes: [] })).statusCode, 400)
  assert.equal((await create({ label: 'admin scope', scopes: ['tokens:manage'] })).statusCode, 400)
  assert.equal((await create({ label: 'dup', scopes: ['public:read', 'public:read'] })).statusCode, 400)
  assert.equal((await create({ label: 'too long', scopes: ['public:read'], expiresInDays: 91 })).statusCode, 400)

  const created = await create({
    label: '测试客户端',
    scopes: ['public:read', 'drafts:read'],
    expiresInDays: 7,
  })
  assert.equal(created.statusCode, 201, created.body)
  const body = created.json() as {
    secret: string
    token: {
      id: number
      tokenId: string
      label: string
      scopes: string[]
      createdBy: string
      expiresAt: string
      lastUsedAt: string | null
      revokedAt: string | null
      expired: boolean
    }
  }
  assert.match(body.secret, /^nfmcp_[A-Za-z0-9_-]{16}_[A-Za-z0-9_-]{43}$/)
  assert.equal(body.token.label, '测试客户端')
  assert.deepEqual(body.token.scopes, ['public:read', 'drafts:read'])
  assert.equal(body.token.createdBy, 'admin')
  assert.equal(body.token.lastUsedAt, null)
  assert.equal(body.token.revokedAt, null)
  assert.equal(body.token.expired, false)
  const parsed = parseMcpToken(body.secret)
  assert.ok(parsed)
  assert.equal(parsed.tokenId, body.token.tokenId)
  const days = (Date.parse(body.token.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)
  assert.ok(days > 6.9 && days <= 7.1, `expiry days ${days}`)
  assert.equal(JSON.stringify(body.token).includes(body.secret), false)
  assert.equal(JSON.stringify(body.token).includes('token_hash'), false)

  const listed = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(listed.statusCode, 200)
  assert.equal(listed.json().tokens.length, 1)
  assert.equal(JSON.stringify(listed.json()).includes(body.secret), false)
  assert.equal(JSON.stringify(listed.json()).includes('token_hash'), false)

  const database = new DatabaseSync(path.join(root, 'storage', 'northframe.db'))
  try {
    const row = database.prepare(
      'SELECT token_id, token_hash, label, scopes, created_by FROM mcp_tokens WHERE id = ?',
    ).get(body.token.id) as {
      token_id: string
      token_hash: string
      label: string
      scopes: string
      created_by: string
    }
    assert.equal(row.token_id, parsed.tokenId)
    assert.equal(row.token_hash, hashMcpTokenSecret(parsed.secretPart, PEPPER))
    assert.match(row.token_hash, /^[a-f0-9]{64}$/)
    assert.equal(row.token_hash.includes(parsed.secretPart), false)
    assert.equal(row.label, '测试客户端')
    assert.deepEqual(JSON.parse(row.scopes), ['public:read', 'drafts:read'])
    assert.equal(row.created_by, 'admin')
    const approvalsTable = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mcp_approvals'",
    ).get() as { name: string } | undefined
    assert.equal(approvalsTable?.name, 'mcp_approvals')
  } finally {
    database.close()
  }

  const audit = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit?action=mcp.token.create',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(audit.statusCode, 200)
  assert.equal(audit.json().entries.length, 1)
  assert.match(audit.json().entries[0].target, new RegExp(`#${body.token.id} 测试客户端`))
  assert.equal(JSON.stringify(audit.json()).includes(body.secret), false)

  const noCsrfDelete = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/mcp/tokens/${body.token.id}`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(noCsrfDelete.statusCode, 403)
  const malformed = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/mcp/tokens/${body.token.id}abc`,
    headers: csrfHeaders(auth),
  })
  assert.equal(malformed.statusCode, 400)
  const publicDelete = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/mcp/tokens/${body.token.id}`,
    headers: { ...csrfHeaders(auth), host: 'localhost:3000', origin: 'http://localhost:3000' },
  })
  assert.equal(publicDelete.statusCode, 404)
  const revoked = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/mcp/tokens/${body.token.id}`,
    headers: csrfHeaders(auth),
  })
  assert.equal(revoked.statusCode, 204)
  const afterRevoke = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.ok(afterRevoke.json().tokens[0].revokedAt)
  assert.equal((await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/mcp/tokens/${body.token.id}`,
    headers: csrfHeaders(auth),
  })).statusCode, 404)
  const revokeAudit = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit?action=mcp.token.revoke',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(revokeAudit.json().entries.length, 1)
})

test('token service enforces format, keyed hash, expiry, revocation and scopes', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-mcp-service-'))
  const storageRoot = path.join(root, 'storage')
  const database = openDatabase(storageRoot)
  let now = Date.parse('2026-12-16T00:00:00.000Z')
  const config = loadConfig({ NORTHFRAME_MCP_TOKEN_PEPPER: PEPPER })
  const service = new McpTokenService(config, database, () => now)
  t.after(async () => {
    try { database.close() } catch { /* already closed */ }
    await rm(root, { recursive: true, force: true })
  })
  assert.equal(MCP_DEFAULT_EXPIRY_DAYS, 30)
  assert.equal(MCP_MAX_EXPIRY_DAYS, 90)
  assert.equal(MCP_GRANTABLE_SCOPES.includes('public:read'), true)
  assert.throws(() => normalizeMcpScopes(['tokens:manage']), /未知|不允许/)
  assert.throws(() => normalizeMcpScopes([]), /至少/)

  const first = service.create({ label: 'first', scopes: ['public:read'] }, 'admin')
  const second = service.create({ label: 'second', scopes: ['drafts:read', 'drafts:write'] }, 'admin')
  assert.notEqual(first.secret, second.secret)
  assert.equal(parseMcpToken(first.secret)?.secretPart.length, 43)
  assert.equal(parseMcpToken('nfmcp_short_bad'), null)
  assert.equal(service.authenticate('not-a-token'), null)
  assert.equal(service.authenticate(null), null)

  const context = service.authenticate(first.secret)
  assert.ok(context)
  assert.equal(context.label, 'first')
  assert.deepEqual(context.scopes, ['public:read'])
  assert.equal(Date.parse(service.list().find((token) => token.id === first.token.id)!.lastUsedAt!) >= now, true)

  const parsed = parseMcpToken(first.secret)!
  const wrongSecret = `${parsed.secretPart.slice(0, -1)}${parsed.secretPart.endsWith('A') ? 'B' : 'A'}`
  assert.equal(service.authenticate(`nfmcp_${parsed.tokenId}_${wrongSecret}`), null)

  const weakerPepperService = new McpTokenService(
    loadConfig({ NORTHFRAME_MCP_TOKEN_PEPPER: 'q'.repeat(32) }),
    database,
    () => now,
  )
  assert.equal(weakerPepperService.authenticate(first.secret), null)

  assert.equal(service.revoke(first.token.id), true)
  assert.equal(service.authenticate(first.secret), null)
  assert.equal(service.revoke(first.token.id), false)
  assert.equal(service.authenticate(second.secret)?.label, 'second')

  now += 31 * 24 * 60 * 60 * 1000
  assert.equal(service.authenticate(second.secret), null)
  assert.equal(service.list().find((token) => token.id === second.token.id)!.expired, true)
})

test('token management reports missing pepper and respects enabled config', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const account = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.deepEqual(account.json().mcp, { enabled: false, status: 'design' })
  const listed = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.deepEqual(listed.json(), { enabled: false, tokenPepperConfigured: false, tokens: [] })
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/mcp/tokens',
    headers: writeHeaders(auth),
    payload: { label: 'no pepper', scopes: ['public:read'] },
  })
  assert.equal(create.statusCode, 503)
  assert.match(create.json().error, /PEPPER/)

  const enabled = await service(t, {
    NORTHFRAME_MCP_ENABLED: 'true',
    NORTHFRAME_MCP_TOKEN_PEPPER: PEPPER,
    NORTHFRAME_MCP_ORIGIN: 'http://mcp.example',
  })
  const enabledAuth = await login(enabled.app)
  const enabledAccount = await enabled.app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: enabledAuth.cookie },
  })
  assert.deepEqual(enabledAccount.json().mcp, { enabled: true, status: 'ready' })
  const enabledList = await enabled.app.inject({
    method: 'GET',
    url: '/api/v1/admin/mcp/tokens',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: enabledAuth.cookie },
  })
  assert.equal(enabledList.json().enabled, true)
  assert.equal(enabledList.json().tokenPepperConfigured, true)
  // The stateless MCP endpoint accepts POST only; GET is rejected without auth.
  assert.equal((await enabled.app.inject({
    method: 'GET',
    url: '/mcp',
    headers: { ...originHeaders('http://mcp.example') },
  })).statusCode, 405)
})
