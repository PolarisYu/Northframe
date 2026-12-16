import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'
import { galleryMediaVariantPath, GALLERY_MEDIA_EDGES, processImage, storeGalleryMediaVariants, storeProcessedImage } from '../src/media'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function makePng(width = 800, height = 600) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 30, g: 100, b: 200 } },
  }).png().toBuffer()
}

async function service(t: test.TestContext) {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-media-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })
  return { app, storageRoot, mediaRoot: path.join(storageRoot, 'media') }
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

function multipart(file: Buffer, options: { filename?: string; type?: string; field?: string } = {}) {
  const boundary = `----northframe${randomUUID()}`
  const field = options.field ?? 'file'
  const filename = options.filename ?? 'test.png'
  const type = options.type ?? 'image/png'
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
    `Content-Type: ${type}\r\n\r\n`,
  )
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  return { body: Buffer.concat([head, file, tail]), contentType: `multipart/form-data; boundary=${boundary}` }
}

test('processImage converts to WebP, strips metadata, and caps the long edge', async () => {
  const input = await sharp({
    create: { width: 4000, height: 1200, channels: 3, background: '#3366cc' },
  }).png().toBuffer()

  const processed = await processImage(input)
  assert.equal(processed.sourceFormat, 'png')
  assert.equal(processed.width, 2560)
  assert.equal(processed.height, 768)
  assert.equal(processed.data.subarray(0, 4).toString('ascii'), 'RIFF')
  assert.equal(processed.data.subarray(8, 12).toString('ascii'), 'WEBP')
  const metadata = await sharp(processed.data).metadata()
  assert.equal(metadata.format, 'webp')
  assert.equal(metadata.exif, undefined)
})

test('processImage rejects non-images and empty input', async () => {
  await assert.rejects(() => processImage(Buffer.from('not an image')), /Unsupported or corrupt image/)
  await assert.rejects(() => processImage(Buffer.alloc(0)), /Empty image/)
})

test('processImage explicitly accepts AVIF (heif/av1) and converts it to WebP', async () => {
  const avif = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#336699' },
  }).avif().toBuffer()
  const processed = await processImage(avif)
  assert.equal(processed.sourceFormat, 'heif')
  assert.equal(processed.width, 64)
  assert.equal(processed.height, 48)
  assert.equal(processed.data.subarray(0, 4).toString('ascii'), 'RIFF')
  assert.equal(processed.data.subarray(8, 12).toString('ascii'), 'WEBP')
})

test('storeProcessedImage is content-addressed and idempotent', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-store-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const data = await sharp({
    create: { width: 10, height: 10, channels: 3, background: '#000' },
  }).webp().toBuffer()

  const first = await storeProcessedImage(root, data)
  const second = await storeProcessedImage(root, data)
  assert.equal(first.url, second.url)
  assert.match(first.url, /^\/media\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{64}\.webp$/)
  assert.deepEqual(await readFile(path.join(root, ...first.relativePath.split('/'))), data)
})

test('gallery variants preserve aspect ratio and cap their long edges', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-gallery-variants-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const original = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: '#3366cc' },
  }).webp().toBuffer()
  const stored = await storeProcessedImage(root, original)
  await storeGalleryMediaVariants(root, stored.relativePath, original)

  for (const edge of GALLERY_MEDIA_EDGES) {
    const variant = galleryMediaVariantPath(stored.relativePath, edge)
    const metadata = await sharp(await readFile(path.join(root, ...variant.split('/')))).metadata()
    assert.equal(metadata.width, edge)
    assert.equal(metadata.height, edge / 2)
    assert.equal(metadata.format, 'webp')
  }
})

test('media upload requires authentication, CSRF, an image and the file field', async (t) => {
  const { app, mediaRoot } = await service(t)
  const png = await makePng()
  const auth = await login(app)

  const unauthBody = multipart(png)
  const unauthenticated = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: { ...originHeaders(ADMIN_ORIGIN), 'content-type': unauthBody.contentType },
    payload: unauthBody.body,
  })
  assert.equal(unauthenticated.statusCode, 401)

  const noCsrf = multipart(png)
  const csrfMissing = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'content-type': noCsrf.contentType },
    payload: noCsrf.body,
  })
  assert.equal(csrfMissing.statusCode, 403)

  const invalid = multipart(Buffer.from('not an image'))
  const invalidResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': invalid.contentType,
    },
    payload: invalid.body,
  })
  assert.equal(invalidResponse.statusCode, 415)

  const wrongField = multipart(png, { field: 'avatar' })
  const wrongFieldResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': wrongField.contentType,
    },
    payload: wrongField.body,
  })
  assert.equal(wrongFieldResponse.statusCode, 400)

  assert.equal(await access(mediaRoot).then(() => true, () => false), true)
})

test('a successful upload stores WebP and serves it with immutable caching', async (t) => {
  const { app, mediaRoot } = await service(t)
  const png = await makePng(1200, 800)
  const auth = await login(app)
  const body = multipart(png, { filename: '../../escape.png' })

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': body.contentType,
    },
    payload: body.body,
  })
  assert.equal(response.statusCode, 200, response.body)
  const uploaded = response.json()
  assert.match(uploaded.url, /^\/media\//)
  assert.equal(uploaded.width, 1200)
  assert.equal(uploaded.height, 800)
  assert.equal(uploaded.bytes > 0, true)
  assert.doesNotMatch(uploaded.url, /escape/)

  const stored = path.join(mediaRoot, ...uploaded.url.replace(/^\/media\//, '').split('/'))
  assert.equal((await readFile(stored)).subarray(0, 4).toString('ascii'), 'RIFF')

  const served = await app.inject({
    method: 'GET',
    url: uploaded.url,
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(served.statusCode, 200)
  assert.equal(served.headers['content-type'], 'image/webp')
  assert.match(String(served.headers['cache-control']), /immutable/)

  for (const edge of GALLERY_MEDIA_EDGES) {
    const variantUrl = `/media/${galleryMediaVariantPath(uploaded.url.replace(/^\/media\//, ''), edge)}`
    const variant = await app.inject({ method: 'GET', url: variantUrl, headers: originHeaders(ADMIN_ORIGIN) })
    assert.equal(variant.statusCode, 200)
    assert.equal(variant.headers['content-type'], 'image/webp')
    assert.match(String(variant.headers['cache-control']), /immutable/)
  }
})

test('the media library lists migrated files outside the content-addressed layout', async (t) => {
  const { app, mediaRoot } = await service(t)
  const auth = await login(app)

  await mkdir(path.join(mediaRoot, 'vanblog'), { recursive: true })
  await writeFile(path.join(mediaRoot, 'vanblog', 'photo.webp'), Buffer.alloc(2048, 1))
  await writeFile(path.join(mediaRoot, 'vanblog', 'photo.gallery-960.webp'), Buffer.alloc(512, 2))
  await writeFile(path.join(mediaRoot, 'vanblog', 'huge.png'), Buffer.alloc(600 * 1024, 3))
  await writeFile(path.join(mediaRoot, 'vanblog', 'logo.svg'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))
  await writeFile(path.join(mediaRoot, 'vanblog', 'notes.txt'), 'not an image')
  await writeFile(path.join(mediaRoot, 'vanblog', '.photo.tmp'), 'tmp')

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(response.statusCode, 200, response.body)
  assert.match(String(response.headers['cache-control']), /no-store/)

  const items = response.json().items as Array<{ url: string; preview: string; bytes: number }>
  const urls = items.map((item) => item.url)
  assert.ok(urls.includes('/media/vanblog/photo.webp'))
  assert.ok(urls.includes('/media/vanblog/logo.svg'))
  assert.ok(!urls.some((url) => url.endsWith('notes.txt')))
  assert.ok(!urls.some((url) => url.endsWith('.photo.tmp')))
  // A 960 derivative is used for the grid; underived large files are still
  // listed so migrated media never becomes invisible to the library.
  assert.equal(
    items.find((item) => item.url.endsWith('photo.webp'))?.preview,
    '/media/vanblog/photo.gallery-960.webp',
  )
  assert.ok(urls.includes('/media/vanblog/huge.png'))

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)
})
