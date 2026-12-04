import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword, tokenDigest } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

interface LoginResult {
  cookiePairs: string[]
  setCookies: string[]
  csrfToken: string
}

async function service(
  t: test.TestContext,
  options: { now?: () => number; production?: boolean } = {},
) {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-auth-'))
  const production = options.production === true
  const publicOrigin = production ? 'https://blog.example' : ORIGIN
  const adminOrigin = production ? 'https://admin.example' : ADMIN_ORIGIN
  const app = await buildApp({
    NODE_ENV: production ? 'production' : 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: publicOrigin,
    NORTHFRAME_ADMIN_ORIGIN: adminOrigin,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  }, { now: options.now })
  t.after(async () => {
    await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })
  return { app, origin: adminOrigin, publicOrigin, storageRoot }
}

async function login(app: FastifyInstance, origin: string, password = ADMIN_PASSWORD): Promise<LoginResult> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(origin),
    payload: { username: 'admin', password },
  })
  assert.equal(response.statusCode, 200, response.body)
  const raw = response.headers['set-cookie']
  const setCookies = Array.isArray(raw) ? raw : raw ? [raw] : []
  const cookiePairs = setCookies.map((value) => value.split(';', 1)[0] ?? '')
  return { cookiePairs, setCookies, csrfToken: response.json().csrfToken }
}

function session(app: FastifyInstance, cookiePairs: string[]) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/auth/session',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: cookiePairs.join('; ') },
  })
}

function overview(app: FastifyInstance, cookiePairs: string[]) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/admin/overview',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: cookiePairs.join('; ') },
  })
}

test('unconfigured authentication fails closed without exposing writes', async (t) => {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-no-auth-'))
  const app = await buildApp({ NODE_ENV: 'test', NORTHFRAME_STORAGE_ROOT: storageRoot })
  t.after(async () => {
    await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })
  const status = await app.inject({ method: 'GET', url: '/api/v1/auth/session' })
  assert.equal(status.statusCode, 200)
  assert.deepEqual(status.json(), { configured: false, authenticated: false })
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/overview' })).statusCode, 401)
  assert.equal((await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: ORIGIN },
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })).statusCode, 503)
})

test('login, protected session, CSRF logout, and cookie attributes form a complete flow', async (t) => {
  const { app, origin, storageRoot } = await service(t)
  assert.equal((await overview(app, [])).statusCode, 401)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/v1/auth/login', headers: originHeaders(origin),
    payload: { username: 'admin', password: 'wrong-password' },
  })).statusCode, 401)

  const { cookiePairs, setCookies, csrfToken } = await login(app, origin)
  assert.equal(cookiePairs.length, 2)
  assert.match(setCookies.find((value) => value.startsWith('nf_admin=')) ?? '', /HttpOnly/i)
  assert.doesNotMatch(setCookies.find((value) => value.startsWith('nf_csrf=')) ?? '', /HttpOnly/i)
  for (const cookie of setCookies) {
    assert.match(cookie, /SameSite=Strict/i)
    assert.match(cookie, /Path=\//i)
    assert.doesNotMatch(cookie, /Secure/i)
  }

  const current = await session(app, cookiePairs)
  assert.equal(current.statusCode, 200)
  assert.equal(current.json().authenticated, true)
  assert.equal(current.json().csrfToken, csrfToken)
  assert.equal(current.headers['cache-control'], 'no-store')
  const protectedOverview = await overview(app, cookiePairs)
  assert.equal(protectedOverview.statusCode, 200)
  assert.deepEqual(protectedOverview.json().capabilities, {
    editorWrite: false,
    mediaUpload: true,
    publish: false,
    mcp: false,
  })

  const rawSessionToken = cookiePairs.find((value) => value.startsWith('nf_admin='))?.split('=')[1] ?? ''
  const database = new DatabaseSync(path.join(storageRoot, 'northframe.db'))
  const stored = database.prepare('SELECT token_hash, csrf_hash FROM admin_sessions').get() as {
    token_hash: string
    csrf_hash: string
  }
  database.close()
  assert.equal(stored.token_hash, tokenDigest(rawSessionToken))
  assert.notEqual(stored.token_hash, rawSessionToken)
  assert.equal(stored.csrf_hash, tokenDigest(csrfToken))
  assert.notEqual(stored.csrf_hash, csrfToken)

  const rejectedLogout = await app.inject({
    method: 'POST', url: '/api/v1/auth/logout',
    headers: { ...originHeaders(origin), cookie: cookiePairs.join('; ') }, payload: {},
  })
  assert.equal(rejectedLogout.statusCode, 403)
  assert.equal((await overview(app, cookiePairs)).statusCode, 200)

  const logout = await app.inject({
    method: 'POST', url: '/api/v1/auth/logout',
    headers: { ...originHeaders(origin), cookie: cookiePairs.join('; '), 'x-csrf-token': csrfToken }, payload: {},
  })
  assert.equal(logout.statusCode, 204)
  assert.equal((await session(app, cookiePairs)).json().authenticated, false)
})

test('idle session expiry invalidates the stored session', async (t) => {
  let now = Date.now()
  const { app, origin } = await service(t, { now: () => now })
  const { cookiePairs } = await login(app, origin)
  assert.equal((await session(app, cookiePairs)).json().authenticated, true)
  now += 24 * 60 * 60 * 1000 + 1
  assert.equal((await session(app, cookiePairs)).json().authenticated, false)
})

test('absolute session expiry cannot be extended by activity', async (t) => {
  let now = Date.now()
  const { app, origin } = await service(t, { now: () => now })
  const { cookiePairs } = await login(app, origin)

  // Exercise the session every six hours. Idle expiry keeps sliding, but the
  // absolute deadline must remain fixed at seven days.
  for (let activity = 0; activity < 27; activity += 1) {
    now += 6 * 60 * 60 * 1000
    assert.equal((await session(app, cookiePairs)).json().authenticated, true)
  }
  now += 6 * 60 * 60 * 1000 + 1
  assert.equal((await session(app, cookiePairs)).json().authenticated, false)
})

test('repeated invalid passwords are rate limited with a generic error', async (t) => {
  const { app, origin } = await service(t)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: originHeaders(origin),
      payload: { username: 'admin', password: `wrong-${attempt}` },
    })
    assert.equal(response.statusCode, 401)
    assert.equal(response.json().error, 'Invalid username or password')
  }
  const limited = await app.inject({
    method: 'POST', url: '/api/v1/auth/login', headers: originHeaders(origin),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(limited.statusCode, 429)
  assert.equal(limited.json().error, 'Too many login attempts')
})

test('production authentication cookies are Secure and host-prefixed', async (t) => {
  const { app, origin } = await service(t, { production: true })
  const response = await app.inject({
    method: 'POST', url: '/api/v1/auth/login',
    headers: { origin, host: 'admin.example' },
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(response.statusCode, 200)
  const raw = response.headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : []
  assert.equal(cookies.length, 2)
  for (const cookie of cookies) {
    assert.match(cookie, /^__Host-nf_/)
    assert.match(cookie, /Secure/i)
    assert.match(cookie, /SameSite=Strict/i)
  }
})

test('percent-encoded admin paths preserve hostname isolation and no-store headers', async (t) => {
  const { app, publicOrigin } = await service(t)
  const publicLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/%61uth/login',
    headers: originHeaders(publicOrigin),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(publicLogin.statusCode, 404)
  assert.equal(publicLogin.headers['set-cookie'], undefined)
  assert.equal(publicLogin.headers['cache-control'], 'no-store')

  const publicOverview = await app.inject({
    method: 'GET',
    url: '/api/v1/%61dmin/overview',
    headers: originHeaders(publicOrigin),
  })
  assert.equal(publicOverview.statusCode, 404)
  assert.equal(publicOverview.headers['cache-control'], 'no-store')

  const adminSession = await app.inject({
    method: 'GET',
    url: '/api/v1/%61uth/session',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(adminSession.statusCode, 200)
  assert.equal(adminSession.headers['cache-control'], 'no-store')
})

test('admin authentication APIs are not exposed on the public hostname', async (t) => {
  const { app, publicOrigin } = await service(t)
  const publicResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/session',
    headers: originHeaders(publicOrigin),
  })
  assert.equal(publicResponse.statusCode, 404)
  const adminResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/session',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(adminResponse.statusCode, 200)
  assert.equal(adminResponse.json().authenticated, false)
})

test('changing administrator credentials revokes existing sessions on startup', async (t) => {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-rotation-'))
  let app: FastifyInstance | undefined
  t.after(async () => {
    if (app) await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })

  app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  const { cookiePairs } = await login(app, ADMIN_ORIGIN)
  await app.close()

  const rotatedHash = await hashPassword('a-different-admin-password')
  app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: rotatedHash,
  })
  assert.equal((await session(app, cookiePairs)).json().authenticated, false)
  assert.equal((await overview(app, cookiePairs)).statusCode, 401)
})

test('disabling authentication revokes sessions before the same credentials are re-enabled', async (t) => {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-disable-auth-'))
  let app: FastifyInstance | undefined
  t.after(async () => {
    if (app) await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })

  app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  const { cookiePairs } = await login(app, ADMIN_ORIGIN)
  await app.close()

  app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: ORIGIN,
  })
  await app.close()

  app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  assert.equal((await session(app, cookiePairs)).json().authenticated, false)
  assert.equal((await overview(app, cookiePairs)).statusCode, 401)
})
