import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import { buildApp } from '../src/app'
import { galleryMediaVariantPath, GALLERY_MEDIA_EDGES } from '../src/media'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-media-del-'))
  const publicRoot = path.join(root, 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicRoot,
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, publicRoot, draftsRoot: path.join(root, 'drafts'), mediaRoot: path.join(root, 'storage', 'media') }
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

async function upload(app: FastifyInstance, auth: { cookie: string; csrfToken: string }) {
  const png = await sharp({
    create: { width: 320, height: 200, channels: 3, background: { r: 10, g: 120, b: 60 } },
  }).png().toBuffer()
  const boundary = `----northframe${randomUUID()}`
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.png"\r\nContent-Type: image/png\r\n\r\n`),
    png,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: body,
  })
  assert.equal(response.statusCode, 200, response.body)
  const url = response.json().url as string
  return { url, digest: path.basename(url, '.webp') }
}

function deleteHeaders(auth: { cookie: string; csrfToken: string }) {
  return { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }
}

test('media list, referenced-deletion conflict, and final removal', async (t) => {
  const { app, draftsRoot, mediaRoot } = await service(t)
  const auth = await login(app)

  const empty = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(empty.statusCode, 200)
  assert.deepEqual(empty.json().media, [])

  const { url, digest } = await upload(app, auth)
  const list = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(list.json().media.length, 1)
  assert.equal(list.json().media[0].digest, digest)
  assert.equal(list.json().media[0].url, url)
  assert.ok(list.json().media[0].bytes > 0)

  // A draft referencing the file blocks deletion with a 409 and locations.
  await mkdir(draftsRoot, { recursive: true })
  await writeFile(path.join(draftsRoot, 'uses-image.md'), `---\ntitle: 用图草稿\n---\n\n![图](${url})\n`)
  const conflict = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: deleteHeaders(auth),
  })
  assert.equal(conflict.statusCode, 409)
  assert.deepEqual(conflict.json().references, [{ store: 'drafts', file: 'uses-image.md' }])
  await access(path.join(mediaRoot, ...url.replace('/media/', '').split('/')))

  // Removing the reference allows deletion; the empty cd/ab directories go away.
  await rm(path.join(draftsRoot, 'uses-image.md'))
  const removed = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: deleteHeaders(auth),
  })
  assert.equal(removed.statusCode, 204)
  await assert.rejects(() => access(path.join(mediaRoot, ...url.replace('/media/', '').split('/'))))
  for (const edge of GALLERY_MEDIA_EDGES) {
    const variant = galleryMediaVariantPath(url.replace('/media/', ''), edge)
    await assert.rejects(() => access(path.join(mediaRoot, ...variant.split('/'))))
  }
  await assert.rejects(() => readdir(path.join(mediaRoot, digest.slice(0, 2), digest.slice(2, 4))))

  const missing = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: deleteHeaders(auth),
  })
  assert.equal(missing.statusCode, 404)
})

test('a public article reference also blocks media deletion', async (t) => {
  const { app, publicRoot } = await service(t)
  const auth = await login(app)
  const { url, digest } = await upload(app, auth)

  await writeFile(path.join(publicRoot, 'posts', 'referencing-post.md'), [
    '---',
    'title: 引用测试文章',
    'slug: referencing-post',
    'summary: 引用媒体的测试文章',
    'publishedAt: 2026-01-01T00:00:00+08:00',
    'category: 测试',
    '---',
    '',
    `正文引用 ![图](${url})。`,
    '',
  ].join('\n'))

  const conflict = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: deleteHeaders(auth),
  })
  assert.equal(conflict.statusCode, 409)
  assert.deepEqual(conflict.json().references, [{ store: 'public', file: path.join('posts', 'referencing-post.md') }])
})

test('media deletion requires authentication, CSRF, a valid digest and the admin host', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const { digest } = await upload(app, auth)

  const unauthenticated = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(unauthenticated.statusCode, 401)

  const noCsrf = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(noCsrf.statusCode, 403)

  const onPublicHost = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/media/${digest}`,
    headers: { origin: 'http://localhost:3000', host: 'localhost:3000', cookie: auth.cookie, 'x-csrf-token': auth.csrfToken },
  })
  assert.equal(onPublicHost.statusCode, 404)

  const invalidDigest = await app.inject({
    method: 'DELETE',
    url: '/api/v1/admin/media/not-a-digest',
    headers: deleteHeaders(auth),
  })
  assert.equal(invalidDigest.statusCode, 400)
})
