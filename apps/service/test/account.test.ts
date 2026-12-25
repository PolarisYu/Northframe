import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-account-'))
  const publicRoot = path.join(root, 'content', 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  await mkdir(path.join(root, 'content', 'drafts'), { recursive: true })
  const env = {
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicRoot,
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'content', 'drafts'),
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PASSWORD),
  }
  const app = await buildApp(env)
  t.after(async () => {
    await app.close().catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, env }
}

async function login(app: FastifyInstance, username = 'admin', password = ADMIN_PASSWORD) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username, password },
  })
  assert.equal(response.statusCode, 200, response.body)
  const raw = response.headers['set-cookie']
  const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((value) => value.split(';', 1)[0] ?? '')
  return { cookie: cookies.join('; '), csrfToken: response.json().csrfToken as string }
}

function requestHeaders(auth: { cookie: string; csrfToken: string }) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
  }
}

async function overview(app: FastifyInstance, auth: { cookie: string }) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/admin/overview',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
}

test('account summary and overview expose the richer workspace state', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const account = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(account.statusCode, 200, account.body)
  assert.match(String(account.headers['cache-control']), /no-store/)
  assert.deepEqual(account.json(), {
    username: 'admin',
    source: 'environment',
    updatedAt: null,
    mcp: { enabled: false, status: 'design' },
    security: {
      idleTimeoutMinutes: 1440,
      idleTimeoutSource: 'environment',
      defaultIdleTimeoutMinutes: 1440,
      absoluteTimeoutHours: 168,
      totpEnabled: false,
      pendingTotp: false,
      recoveryCodesRemaining: 0,
      passkeyCount: 0,
      oidcEnabled: false,
      oidcLabel: null,
    },
  })

  const status = await overview(app, auth)
  assert.equal(status.statusCode, 200, status.body)
  const body = status.json()
  assert.equal(body.site.settingsExists, false)
  assert.match(String(body.site.publicOrigin), /^https?:\/\//)
  assert.equal(body.counts.publicArticles, 0)
  assert.equal(body.counts.drafts, 0)
  assert.equal(body.media.items, 0)
  assert.equal(body.views.total, 0)
  assert.deepEqual(body.comments, { pending: 0, approved: 0, rejected: 0, total: 0 })
  assert.equal(body.release.current, null)
  assert.deepEqual(body.recentPosts, [])
  assert.equal(body.account.username, 'admin')
  assert.equal(body.capabilities.mcp, false)
})

test('changing credentials requires the current password and invalidates old sessions', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const headers = requestHeaders(auth)

  const wrongCurrent = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers,
    payload: { currentPassword: 'wrong-current-password', newPassword: 'new-account-password-123' },
  })
  assert.equal(wrongCurrent.statusCode, 401)

  const noChange = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers,
    payload: { currentPassword: ADMIN_PASSWORD, username: 'admin' },
  })
  assert.equal(noChange.statusCode, 400)

  const shortPassword = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers,
    payload: { currentPassword: ADMIN_PASSWORD, newPassword: 'too-short' },
  })
  assert.equal(shortPassword.statusCode, 400)

  const invalidUsername = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers,
    payload: { currentPassword: ADMIN_PASSWORD, username: '<script>' },
  })
  assert.equal(invalidUsername.statusCode, 400)

  const changed = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers,
    payload: {
      currentPassword: ADMIN_PASSWORD,
      username: 'operator',
      newPassword: 'new-account-password-123',
    },
  })
  assert.equal(changed.statusCode, 200, changed.body)
  assert.equal(changed.json().relogin, true)
  assert.equal(changed.json().username, 'operator')
  assert.equal(changed.json().source, 'database')
  assert.ok((changed.headers['set-cookie'] ?? []).length > 0)

  assert.equal((await overview(app, auth)).statusCode, 401)

  const oldLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(oldLogin.statusCode, 401)

  const next = await login(app, 'operator', 'new-account-password-123')
  const summary = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: next.cookie },
  })
  assert.equal(summary.json().username, 'operator')
  assert.equal(summary.json().source, 'database')
  assert.match(summary.json().updatedAt, /^\d{4}-\d{2}-\d{2}T/)
})

test('environment credential changes reset the database override for recovery', async (t) => {
  const { app, root } = await service(t)
  const auth = await login(app)
  const changed = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers: requestHeaders(auth),
    payload: { currentPassword: ADMIN_PASSWORD, username: 'operator', newPassword: 'new-account-password-123' },
  })
  assert.equal(changed.statusCode, 200, changed.body)
  await app.close()

  const recovered = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: path.join(root, 'content', 'public'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'content', 'drafts'),
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: await hashPassword('recovered-password-123'),
  })
  const loginResponse = await recovered.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: 'recovered-password-123' },
  })
  assert.equal(loginResponse.statusCode, 200, loginResponse.body)
  const raw = loginResponse.headers['set-cookie']
  const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((value) => value.split(';', 1)[0] ?? '')
  const account = await recovered.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: cookies.join('; ') },
  })
  assert.equal(account.json().username, 'admin')
  assert.equal(account.json().source, 'environment')

  const oldOperator = await recovered.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'operator', password: 'new-account-password-123' },
  })
  assert.equal(oldOperator.statusCode, 401)
  await recovered.close()
})

test('account changes require admin, CSRF and the admin hostname', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)

  const noCsrf = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'content-type': 'application/json',
    },
    payload: { currentPassword: ADMIN_PASSWORD, newPassword: 'new-account-password-123' },
  })
  assert.equal(noCsrf.statusCode, 403)

  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)
  assert.match(String(publicHost.headers['cache-control']), /no-store/)
  assert.match(String(publicHost.headers['x-robots-tag']), /noindex/)

  // Public-host auth/admin requests are rejected before body parsing or schema
  // validation, so malformed bodies cannot disclose route schemas.
  const malformedPublicLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: 'localhost:3000', 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(malformedPublicLogin.statusCode, 404)
  assert.match(String(malformedPublicLogin.headers['cache-control']), /no-store/)

  const malformedPublicAdmin = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers: { host: 'localhost:3000', 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(malformedPublicAdmin.statusCode, 404)
  assert.match(String(malformedPublicAdmin.headers['cache-control']), /no-store/)

  // Admin-host validation errors still carry no-store after early header setup.
  const malformedAdmin = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account',
    headers: { ...originHeaders(ADMIN_ORIGIN), 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(malformedAdmin.statusCode, 400)
  assert.match(String(malformedAdmin.headers['cache-control']), /no-store/)
})
