import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'
const READER_PASSWORD = 'reader-secret-123'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext, now?: () => number) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-private-'))
  const app = await buildApp(
    {
      NODE_ENV: 'test',
      NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
      NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
      NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'private'),
      NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
      NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
      NORTHFRAME_ADMIN_USERNAME: 'admin',
      NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
    },
    { now },
  )
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, privateRoot: path.join(root, 'private') }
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

function adminWriteHeaders(auth: { cookie: string; csrfToken: string }) {
  return { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }
}

function draftSource(slug: string, body: string) {
  return [
    '---',
    `title: 私密 ${slug}`,
    `slug: ${slug}`,
    'summary: 私密文章摘要',
    'publishedAt: 2026-12-05T12:00:00+08:00',
    'category: 私密',
    'tags: []',
    'top: 0',
    'visibility: public',
    '---',
    '',
    body,
    '',
  ].join('\n')
}

async function createPrivateArticle(
  app: FastifyInstance,
  auth: { cookie: string; csrfToken: string },
  slug: string,
  password = READER_PASSWORD,
  body = 'PRIVATE_E2E_BODY 私密正文。\n\n$E = mc^2$',
) {
  const existing = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/drafts/${slug}`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  const baseDigest = existing.statusCode === 200 ? existing.json().digest as string : null
  const created = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/drafts/${slug}`,
    headers: {
      ...adminWriteHeaders(auth),
      ...(baseDigest ? { 'if-match': `"${baseDigest}"` } : {}),
    },
    payload: { content: draftSource(slug, body) },
  })
  assert.equal(created.statusCode, 200, created.body)
  const promoted = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/drafts/${slug}/promote-private`,
    headers: adminWriteHeaders(auth),
    payload: { password },
  })
  assert.equal(promoted.statusCode, 200, promoted.body)
  return promoted
}

function unlock(app: FastifyInstance, slug: string, password: string, cookie?: string) {
  return app.inject({
    method: 'POST',
    url: `/private/${slug}/`,
    headers: {
      ...originHeaders(PUBLIC_ORIGIN),
      'content-type': 'application/x-www-form-urlencoded',
      ...(cookie ? { cookie } : {}),
    },
    payload: `password=${encodeURIComponent(password)}`,
  })
}

test('private articles require an article-scoped grant and never expose the password', async (t) => {
  const { app, privateRoot } = await service(t)
  const auth = await login(app)
  await createPrivateArticle(app, auth, 'secret-notes')

  // The stored file uses visibility: password and a scrypt hash, never plaintext.
  const stored = await readFile(path.join(privateRoot, 'posts', 'secret-notes.md'), 'utf8')
  assert.match(stored, /visibility: password/)
  assert.match(stored, /passwordHash: scrypt\$/)
  assert.equal(stored.includes(READER_PASSWORD), false)
  assert.match(stored, /PRIVATE_E2E_BODY/)

  const anonymous = await app.inject({ method: 'GET', url: '/private/secret-notes/', headers: originHeaders(PUBLIC_ORIGIN) })
  assert.equal(anonymous.statusCode, 401)
  assert.match(anonymous.body, /文章密码/)
  assert.equal(anonymous.body.includes('PRIVATE_E2E_BODY'), false)
  assert.match(String(anonymous.headers['cache-control']), /no-store/)

  const wrong = await unlock(app, 'secret-notes', 'wrong-password')
  assert.equal(wrong.statusCode, 401)
  assert.match(wrong.body, /密码不正确/)

  const unlocked = await unlock(app, 'secret-notes', READER_PASSWORD)
  assert.equal(unlocked.statusCode, 303, unlocked.body)
  const setCookie = String(unlocked.headers['set-cookie'])
  assert.match(setCookie, /nf_grant_secret-notes=/)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Strict/i)
  assert.match(setCookie, /Path=\/private\/secret-notes/)
  const grantCookie = setCookie.split(';', 1)[0] ?? ''

  const authorized = await app.inject({
    method: 'GET',
    url: '/private/secret-notes/',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grantCookie },
  })
  assert.equal(authorized.statusCode, 200, authorized.body)
  assert.match(authorized.body, /PRIVATE_E2E_BODY/)
  assert.match(authorized.body, /class="katex"/)
  assert.match(authorized.body, /\/fonts\/katex\/KaTeX_Main-Regular\.woff2/)
  assert.match(String(authorized.headers['cache-control']), /no-store/)
  assert.match(authorized.body, /noindex,nofollow,noarchive/)

  // A grant is scoped to exactly one article.
  await createPrivateArticle(app, auth, 'other-secret')
  const crossArticle = await app.inject({
    method: 'GET',
    url: '/private/other-secret/',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grantCookie },
  })
  assert.equal(crossArticle.statusCode, 401)

  const missing = await app.inject({ method: 'GET', url: '/private/no-such-article/', headers: originHeaders(PUBLIC_ORIGIN) })
  assert.equal(missing.statusCode, 404)
})

test('password rotation revokes existing grants and the old password stops working', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  await createPrivateArticle(app, auth, 'rotating')
  const unlocked = await unlock(app, 'rotating', READER_PASSWORD)
  const grantCookie = String(unlocked.headers['set-cookie']).split(';', 1)[0] ?? ''

  // Re-promoting with a new password rotates the article credential.
  await createPrivateArticle(app, auth, 'rotating', 'new-reader-secret-456')

  const oldGrant = await app.inject({
    method: 'GET',
    url: '/private/rotating/',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grantCookie },
  })
  assert.equal(oldGrant.statusCode, 401)
  const oldPassword = await unlock(app, 'rotating', READER_PASSWORD)
  assert.equal(oldPassword.statusCode, 401)
  const newPassword = await unlock(app, 'rotating', 'new-reader-secret-456')
  assert.equal(newPassword.statusCode, 303)
})

test('expired grants are rejected', async (t) => {
  let clock = Date.parse('2026-12-05T12:00:00Z')
  const { app } = await service(t, () => clock)
  const auth = await login(app)
  await createPrivateArticle(app, auth, 'expiring')
  const unlocked = await unlock(app, 'expiring', READER_PASSWORD)
  const grantCookie = String(unlocked.headers['set-cookie']).split(';', 1)[0] ?? ''

  clock += 25 * 60 * 60 * 1000
  const expired = await app.inject({
    method: 'GET',
    url: '/private/expiring/',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grantCookie },
  })
  assert.equal(expired.statusCode, 401)
})

test('unlock attempts are rate limited per IP and article', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  await createPrivateArticle(app, auth, 'bruteforce')
  for (let i = 0; i < 5; i += 1) {
    const attempt = await unlock(app, 'bruteforce', `wrong-${i}`)
    assert.equal(attempt.statusCode, 401)
  }
  const limited = await unlock(app, 'bruteforce', 'wrong-final')
  assert.equal(limited.statusCode, 429)
  // Even the correct password is rejected while the limiter is active.
  const blocked = await unlock(app, 'bruteforce', READER_PASSWORD)
  assert.equal(blocked.statusCode, 429)
})

test('private article passwords require at least 12 characters', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/short-password',
    headers: adminWriteHeaders(auth),
    payload: { content: draftSource('short-password', '正文') },
  })
  assert.equal(created.statusCode, 200, created.body)
  const rejected = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/short-password/promote-private',
    headers: adminWriteHeaders(auth),
    payload: { password: '12345678901' },
  })
  assert.equal(rejected.statusCode, 400)
  const accepted = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/short-password/promote-private',
    headers: adminWriteHeaders(auth),
    payload: { password: '123456789012' },
  })
  assert.equal(accepted.statusCode, 200, accepted.body)
})

test('distributed unlock attempts share a global per-article budget', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  await createPrivateArticle(app, auth, 'distributed-guess')
  for (let index = 0; index < 30; index += 1) {
    const attempt = await app.inject({
      method: 'POST',
      url: '/private/distributed-guess/',
      remoteAddress: `198.51.100.${index + 1}`,
      headers: { ...originHeaders(PUBLIC_ORIGIN), 'content-type': 'application/x-www-form-urlencoded' },
      payload: `password=wrong-${index}`,
    })
    assert.equal(attempt.statusCode, 401, `attempt ${index}`)
  }
  const limited = await app.inject({
    method: 'POST',
    url: '/private/distributed-guess/',
    remoteAddress: '198.51.100.200',
    headers: { ...originHeaders(PUBLIC_ORIGIN), 'content-type': 'application/x-www-form-urlencoded' },
    payload: `password=${encodeURIComponent(READER_PASSWORD)}`,
  })
  assert.equal(limited.statusCode, 429)
})

test('promote-private rejects duplicate YAML keys strictly', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const duplicateSource = draftSource('duplicate-yaml', '正文').replace(
    'title: 私密 duplicate-yaml',
    'title: first\ntitle: second',
  )
  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/duplicate-yaml',
    headers: adminWriteHeaders(auth),
    payload: { content: duplicateSource },
  })
  assert.equal(created.statusCode, 200, created.body)
  const promoted = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/duplicate-yaml/promote-private',
    headers: adminWriteHeaders(auth),
    payload: { password: READER_PASSWORD },
  })
  assert.equal(promoted.statusCode, 400)
  assert.match(promoted.json().error, /YAML/i)
})

test('public → private removes the public source file', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-toprivate-'))
  const publicRoot = path.join(root, 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  const publicFile = path.join(publicRoot, 'posts', 'moving-private.md')
  await writeFile(publicFile, draftSource('moving-private', '公开正文。'))

  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'private'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicRoot,
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  const auth = await login(app)
  const promoted = await createPrivateArticle(app, auth, 'moving-private')
  assert.equal(promoted.json().removedPublic, true)
  await assert.rejects(() => readFile(publicFile, 'utf8'))
  // The private copy is readable through the grant flow.
  const unlocked = await unlock(app, 'moving-private', READER_PASSWORD)
  assert.equal(unlocked.statusCode, 303)
})

test('private article HTML is sanitized through the shared renderer', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  await createPrivateArticle(
    app,
    auth,
    'hostile-private',
    READER_PASSWORD,
    '安全段落。\n\n<script>window.__pwned = 1</script>\n\n<img src="x" onerror="window.__pwned = 2">',
  )
  const unlocked = await unlock(app, 'hostile-private', READER_PASSWORD)
  const grantCookie = String(unlocked.headers['set-cookie']).split(';', 1)[0] ?? ''
  const page = await app.inject({
    method: 'GET',
    url: '/private/hostile-private/',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grantCookie },
  })
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /安全段落/)
  assert.equal(page.body.includes('<script>window.__pwned'), false)
  assert.equal(page.body.includes('onerror='), false)
})
