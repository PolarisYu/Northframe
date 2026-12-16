import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'
const READER_PASSWORD = 'reader-secret-123'

const originHeaders = (origin: string) => ({ origin, host: new URL(origin).host })

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-pmedia-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'private'),
    NORTHFRAME_PRIVATE_MEDIA_ROOT: path.join(root, 'private-media'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, privateMediaRoot: path.join(root, 'private-media') }
}

async function login(app: FastifyInstance) {
  const response = await app.inject({
    method: 'POST', url: '/api/v1/auth/login', headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  const raw = response.headers['set-cookie']
  const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((c) => c.split(';', 1)[0] ?? '').join('; ')
  return { cookie: cookies, csrfToken: response.json().csrfToken as string }
}

const adminHeaders = (auth: { cookie: string; csrfToken: string }) =>
  ({ ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'x-csrf-token': auth.csrfToken })

async function uploadPrivate(app: FastifyInstance, auth: { cookie: string; csrfToken: string }, background = '#123456') {
  const png = await sharp({ create: { width: 300, height: 200, channels: 3, background } }).png().toBuffer()
  const boundary = `----nf${randomUUID()}`
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="p.png"\r\nContent-Type: image/png\r\n\r\n`),
    png, Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  const response = await app.inject({
    method: 'POST', url: '/api/v1/admin/private-media',
    headers: { ...adminHeaders(auth), 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  })
  assert.equal(response.statusCode, 200, response.body)
  const url = response.json().url as string
  return { url, digest: path.basename(url, '.webp') }
}

function privateDraft(slug: string, body: string) {
  return [
    '---', `title: ${slug}`, `slug: ${slug}`, 'summary: 私密', 'publishedAt: 2026-12-05T12:00:00+08:00',
    'category: 私密', 'tags: []', 'top: 0', 'visibility: public', '---', '', body, '',
  ].join('\n')
}

async function promotePrivate(app: FastifyInstance, auth: { cookie: string; csrfToken: string }, slug: string, body: string) {
  const existing = await app.inject({ method: 'GET', url: `/api/v1/admin/drafts/${slug}`, headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie } })
  const base = existing.statusCode === 200 ? existing.json().digest as string : null
  const put = await app.inject({
    method: 'PUT', url: `/api/v1/admin/drafts/${slug}`,
    headers: { ...adminHeaders(auth), ...(base ? { 'if-match': `"${base}"` } : {}) },
    payload: { content: privateDraft(slug, body) },
  })
  assert.equal(put.statusCode, 200, put.body)
  const promoted = await app.inject({
    method: 'POST', url: `/api/v1/admin/drafts/${slug}/promote-private`,
    headers: adminHeaders(auth), payload: { password: READER_PASSWORD },
  })
  assert.equal(promoted.statusCode, 200, promoted.body)
}

async function unlock(app: FastifyInstance, slug: string) {
  const response = await app.inject({
    method: 'POST', url: `/private/${slug}/`,
    headers: { ...originHeaders(PUBLIC_ORIGIN), 'content-type': 'application/x-www-form-urlencoded' },
    payload: `password=${encodeURIComponent(READER_PASSWORD)}`,
  })
  assert.equal(response.statusCode, 303)
  return String(response.headers['set-cookie']).split(';', 1)[0] ?? ''
}

test('private media is only served to the granting article that references it', async (t) => {
  const { app, privateMediaRoot } = await service(t)
  const auth = await login(app)
  const { url, digest } = await uploadPrivate(app, auth)
  assert.match(url, /^\/private-media\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{64}\.webp$/)
  assert.equal(digest.length, 64)

  const scopedPath = url.replace('/private-media/', '')
  await promotePrivate(app, auth, 'hidden-with-image', `配图：\n\n![私图](${url})\n`)

  const anonymous = await app.inject({ method: 'GET', url: `/private/hidden-with-image/media/${scopedPath}`, headers: originHeaders(PUBLIC_ORIGIN) })
  assert.equal(anonymous.statusCode, 401)

  const grant = await unlock(app, 'hidden-with-image')
  const served = await app.inject({ method: 'GET', url: `/private/hidden-with-image/media/${scopedPath}`, headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grant } })
  assert.equal(served.statusCode, 200)
  assert.equal(served.headers['content-type'], 'image/webp')
  assert.match(String(served.headers['cache-control']), /no-store/)
  assert.match(String(served.headers['x-content-type-options']), /nosniff/)

  // A grant for one article cannot fetch it through another article's scope.
  await promotePrivate(app, auth, 'other-article', '无图正文。')
  const wrongScope = await app.inject({ method: 'GET', url: `/private/other-article/media/${scopedPath}`, headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grant } })
  assert.notEqual(wrongScope.statusCode, 200)

  // There is no public route for private media.
  const publicAttempt = await app.inject({ method: 'GET', url: `/media/${scopedPath}`, headers: originHeaders(PUBLIC_ORIGIN) })
  assert.equal(publicAttempt.statusCode, 404)
  const directAttempt = await app.inject({ method: 'GET', url: url, headers: originHeaders(PUBLIC_ORIGIN) })
  assert.notEqual(directAttempt.statusCode, 200)

  // Unreferenced private media is not fetchable even with a valid grant.
  const { url: unreferenced, digest: unreferencedDigest } = await uploadPrivate(app, auth, '#abcdef')
  const unreferencedPath = unreferenced.replace('/private-media/', '')
  const notReferenced = await app.inject({ method: 'GET', url: `/private/hidden-with-image/media/${unreferencedPath}`, headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grant } })
  assert.equal(notReferenced.statusCode, 404)

  // Deletion is blocked while the private article references the file.
  const blocked = await app.inject({ method: 'DELETE', url: `/api/v1/admin/private-media/${digest}`, headers: adminHeaders(auth) })
  assert.equal(blocked.statusCode, 409)
  assert.ok(blocked.json().references.some((reference: { store: string }) => reference.store === 'private'))

  const removed = await app.inject({ method: 'DELETE', url: `/api/v1/admin/private-media/${unreferencedDigest}`, headers: adminHeaders(auth) })
  assert.equal(removed.statusCode, 204)
  void privateMediaRoot
})

test('plain-text or code mentions do not authorize private media access', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const { url } = await uploadPrivate(app, auth)
  const scopedPath = url.replace('/private-media/', '')

  await promotePrivate(app, auth, 'mention-only', `正文提到 \`${url}\` 以及普通文本 ${url}，并不加载图片。\n`)
  const mentionGrant = await unlock(app, 'mention-only')
  const mentionFetch = await app.inject({
    method: 'GET',
    url: `/private/mention-only/media/${scopedPath}`,
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: mentionGrant },
  })
  assert.equal(mentionFetch.statusCode, 404)

  await promotePrivate(app, auth, 'html-image', `<img src="${url}" alt="实际图片">\n`)
  const imageGrant = await unlock(app, 'html-image')
  const imageFetch = await app.inject({
    method: 'GET',
    url: `/private/html-image/media/${scopedPath}`,
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: imageGrant },
  })
  assert.equal(imageFetch.statusCode, 200)
  assert.equal(imageFetch.headers['content-type'], 'image/webp')
})

test('the private article page rewrites media URLs to article scope', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const { url } = await uploadPrivate(app, auth)
  await promotePrivate(app, auth, 'rewrite-check', `![图](${url})\n`)
  const grant = await unlock(app, 'rewrite-check')
  const page = await app.inject({ method: 'GET', url: '/private/rewrite-check/', headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: grant } })
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /\/private\/rewrite-check\/media\//)
  assert.equal(page.body.includes('/private-media/'), false)
})

test('private media endpoints require admin auth, CSRF and the admin host', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const unauth = await app.inject({ method: 'GET', url: '/api/v1/admin/private-media', headers: originHeaders(ADMIN_ORIGIN) })
  assert.equal(unauth.statusCode, 401)
  const noCsrf = await app.inject({
    method: 'DELETE', url: `/api/v1/admin/private-media/${'a'.repeat(64)}`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(noCsrf.statusCode, 403)
  const onPublic = await app.inject({
    method: 'GET', url: '/api/v1/admin/private-media',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(onPublic.statusCode, 404)
  const badDigest = await app.inject({ method: 'DELETE', url: '/api/v1/admin/private-media/nope', headers: adminHeaders(auth) })
  assert.equal(badDigest.statusCode, 400)
})
