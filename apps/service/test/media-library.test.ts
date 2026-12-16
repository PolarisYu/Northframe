import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function webp(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 90, b: 160 } },
  }).webp().toBuffer()
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-library-'))
  const publicRoot = path.join(root, 'public')
  const draftsRoot = path.join(root, 'drafts')
  const privateContentRoot = path.join(root, 'private')
  const storageRoot = path.join(root, 'storage')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  await mkdir(draftsRoot, { recursive: true })
  await mkdir(privateContentRoot, { recursive: true })
  await mkdir(storageRoot, { recursive: true })
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_DRAFTS_ROOT: draftsRoot,
    NORTHFRAME_PRIVATE_CONTENT_ROOT: privateContentRoot,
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
  return {
    app,
    root,
    publicRoot,
    draftsRoot,
    privateContentRoot,
    storageRoot,
    mediaRoot: path.join(storageRoot, 'media'),
    privateMediaRoot: path.join(storageRoot, 'private-media'),
    metadataPath: path.join(storageRoot, 'media-library.json'),
  }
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

async function writePhoto(mediaRoot: string, relative: string, width = 320, height = 200) {
  const target = path.join(mediaRoot, ...relative.split('/'))
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, await webp(width, height))
  if (relative.endsWith('.webp')) {
    const derivative = target.replace(/\.webp$/i, '.gallery-960.webp')
    await writeFile(derivative, await webp(Math.min(width, 960), Math.round((Math.min(width, 960) / width) * height)))
  }
}

function publicPost(reference: string) {
  return [
    '---',
    'title: 引用测试',
    'slug: media-reference',
    'summary: 媒体引用测试文章，用来验证引用扫描。',
    'publishedAt: 2026-01-01T00:00:00+08:00',
    'category: 测试',
    '---',
    '',
    `![图](${reference})`,
    '',
  ].join('\n')
}

test('the library lists originals with metadata, dimensions and references', async (t) => {
  const { app, publicRoot, mediaRoot } = await service(t)
  const auth = await login(app)
  await writePhoto(mediaRoot, 'vanblog/photo.webp', 320, 200)
  await writePhoto(mediaRoot, 'vanblog/orphan.webp', 120, 80)
  await writeFile(path.join(publicRoot, 'posts', 'media-reference.md'), publicPost('/media/vanblog/photo.webp'))

  const listing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(listing.statusCode, 200, listing.body)
  assert.match(String(listing.headers['cache-control']), /no-store/)
  const body = listing.json() as {
    totalBytes: number
    items: Array<{ url: string; preview: string; alt: string; bytes: number }>
  }
  assert.ok(body.totalBytes > 0)
  const urls = body.items.map((item) => item.url)
  assert.ok(urls.includes('/media/vanblog/photo.webp'))
  assert.ok(urls.includes('/media/vanblog/orphan.webp'))
  // Generated derivatives are not separate library items.
  assert.ok(!urls.some((url) => url.includes('.gallery-960.')))

  const info = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/info?url=%2Fmedia%2Fvanblog%2Fphoto.webp',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(info.statusCode, 200, info.body)
  const item = info.json().item as {
    width: number
    height: number
    preview: string
    references: Array<{ store: string; file: string }>
  }
  assert.equal(item.width, 320)
  assert.equal(item.height, 200)
  assert.equal(item.preview, '/media/vanblog/photo.gallery-960.webp')
  assert.deepEqual(item.references, [{ store: 'public', file: path.join('posts', 'media-reference.md').split(path.sep).join('/') }])

  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/media/library/metadata',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': 'application/json',
    },
    payload: { url: '/media/vanblog/photo.webp', alt: '一张测试照片', caption: '说明文字' },
  })
  assert.equal(saved.statusCode, 200, saved.body)
  assert.deepEqual(saved.json(), { url: '/media/vanblog/photo.webp', alt: '一张测试照片', caption: '说明文字' })

  const withMetadata = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  const savedItem = (withMetadata.json().items as Array<{ url: string; alt: string }>)
    .find((entry) => entry.url === '/media/vanblog/photo.webp')
  assert.equal(savedItem?.alt, '一张测试照片')

  const cleared = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/media/library/metadata',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': 'application/json',
    },
    payload: { url: '/media/vanblog/photo.webp', alt: '', caption: '' },
  })
  assert.equal(cleared.statusCode, 200, cleared.body)
  const metadataFile = JSON.parse(await readFile(path.join(path.dirname(mediaRoot), 'media-library.json'), 'utf8'))
  assert.equal(metadataFile['/media/vanblog/photo.webp'], undefined)

  const missing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/info?url=%2Fmedia%2Fnope.webp',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(missing.statusCode, 404)
})

test('metadata writes reject traversal, unknown files and oversized text', async (t) => {
  const { app, mediaRoot } = await service(t)
  const auth = await login(app)
  await writePhoto(mediaRoot, 'vanblog/photo.webp')
  const headers = {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
  }

  for (const url of ['/media/../secret.webp', '/media/vanblog', 'https://evil.example/x.webp']) {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/media/library/metadata',
      headers,
      payload: { url, alt: 'x' },
    })
    assert.ok([400, 404].includes(response.statusCode), `${url}: ${response.statusCode}`)
  }

  const unknown = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/media/library/metadata',
    headers,
    payload: { url: '/media/vanblog/missing.webp', alt: 'x' },
  })
  assert.equal(unknown.statusCode, 404)

  const tooLong = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/media/library/metadata',
    headers,
    payload: { url: '/media/vanblog/photo.webp', alt: 'x'.repeat(301) },
  })
  assert.equal(tooLong.statusCode, 400)

  const anonymous = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/media/library/metadata',
    headers: { ...originHeaders(ADMIN_ORIGIN), 'content-type': 'application/json' },
    payload: { url: '/media/vanblog/photo.webp', alt: 'x' },
  })
  assert.equal(anonymous.statusCode, 401)
})

test('orphan scan and bulk delete keep referenced files and remove unused ones', async (t) => {
  const { app, publicRoot, mediaRoot } = await service(t)
  const auth = await login(app)
  await writePhoto(mediaRoot, 'vanblog/photo.webp')
  await writePhoto(mediaRoot, 'vanblog/orphan.webp')
  const referenceFile = path.join(publicRoot, 'posts', 'media-reference.md')
  await writeFile(referenceFile, publicPost('/media/vanblog/photo.webp'))

  const scan = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/usage',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(scan.statusCode, 200, scan.body)
  const usage = scan.json() as { total: number; orphanCount: number; orphans: string[]; references: Record<string, unknown[]> }
  assert.equal(usage.total, 2)
  assert.equal(usage.orphanCount, 1)
  assert.deepEqual(usage.orphans, ['/media/vanblog/orphan.webp'])
  assert.equal(usage.references['/media/vanblog/photo.webp']?.length, 1)

  const deleteHeaders = {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
  }
  const removedOrphan = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: deleteHeaders,
    payload: { urls: ['/media/vanblog/orphan.webp'] },
  })
  assert.equal(removedOrphan.statusCode, 200, removedOrphan.body)
  assert.deepEqual(removedOrphan.json().deleted, ['/media/vanblog/orphan.webp'])
  await assert.rejects(() => readFile(path.join(mediaRoot, 'vanblog', 'orphan.webp')))

  const blocked = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: deleteHeaders,
    payload: { urls: ['/media/vanblog/photo.webp'] },
  })
  assert.equal(blocked.statusCode, 200, blocked.body)
  assert.deepEqual(blocked.json().deleted, [])
  assert.equal(blocked.json().skipped[0].reason, 'referenced')
  await readFile(path.join(mediaRoot, 'vanblog', 'photo.webp'))

  // A direct derivative URL is refused even though it was never listed.
  const derivative = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: deleteHeaders,
    payload: { urls: ['/media/vanblog/photo.gallery-960.webp'] },
  })
  assert.equal(derivative.statusCode, 200, derivative.body)
  assert.equal(derivative.json().skipped[0].reason, 'derivative')

  // Removing the last reference allows deleting the original and derivatives.
  await rm(referenceFile)
  const removedPhoto = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: deleteHeaders,
    payload: { urls: ['/media/vanblog/photo.webp'] },
  })
  assert.equal(removedPhoto.statusCode, 200, removedPhoto.body)
  assert.deepEqual(removedPhoto.json().deleted, ['/media/vanblog/photo.webp'])
  await assert.rejects(() => readFile(path.join(mediaRoot, 'vanblog', 'photo.webp')))
  await assert.rejects(() => readFile(path.join(mediaRoot, 'vanblog', 'photo.gallery-960.webp')))
})

test('public media scans private articles and normalizes encoded URLs', async (t) => {
  const { app, privateContentRoot, mediaRoot } = await service(t)
  const auth = await login(app)
  await writePhoto(mediaRoot, 'vanblog/photo one.webp')
  await mkdir(path.join(privateContentRoot, 'posts'), { recursive: true })
  await writeFile(path.join(privateContentRoot, 'posts', 'private-reference.md'), [
    '---',
    'title: 私有引用',
    'slug: private-reference',
    '---',
    '',
    '![编码引用](/media/vanblog/photo%20one.webp)',
    '',
  ].join('\n'))

  const scan = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/usage',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(scan.statusCode, 200, scan.body)
  const usage = scan.json() as {
    orphanCount: number
    references: Record<string, Array<{ store: string; file: string }>>
  }
  assert.equal(usage.orphanCount, 0)
  assert.deepEqual(usage.references['/media/vanblog/photo one.webp'], [
    { store: 'private', file: 'posts/private-reference.md' },
  ])

  const removal = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': 'application/json',
    },
    payload: { urls: ['/media/vanblog/photo one.webp'] },
  })
  assert.equal(removal.statusCode, 200, removal.body)
  assert.deepEqual(removal.json().deleted, [])
  assert.equal(removal.json().skipped[0].reason, 'referenced')
  await readFile(path.join(mediaRoot, 'vanblog', 'photo one.webp'))
})

test('site.yaml media references are never reported as orphans', async (t) => {
  const { app, root, mediaRoot } = await service(t)
  const auth = await login(app)
  await writePhoto(mediaRoot, 'vanblog/logo.webp')
  await writePhoto(mediaRoot, 'vanblog/share.webp')
  await writePhoto(mediaRoot, 'vanblog/orphan.webp')
  await writeFile(path.join(root, 'site.yaml'), [
    'identity:',
    '  name: Test',
    '  logo: /media/vanblog/logo.webp',
    'seo:',
    '  image: /media/vanblog/share.webp',
    '',
  ].join('\n'))

  const scan = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/usage',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(scan.statusCode, 200, scan.body)
  const usage = scan.json() as {
    orphanCount: number
    orphans: string[]
    references: Record<string, Array<{ store: string; file: string }>>
  }
  assert.deepEqual(usage.orphans, ['/media/vanblog/orphan.webp'])
  assert.deepEqual(usage.references['/media/vanblog/logo.webp'], [{ store: 'public', file: 'site.yaml' }])
  assert.deepEqual(usage.references['/media/vanblog/share.webp'], [{ store: 'public', file: 'site.yaml' }])

  const blocked = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/media/library/delete',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'content-type': 'application/json',
    },
    payload: { urls: ['/media/vanblog/logo.webp'] },
  })
  assert.equal(blocked.statusCode, 200, blocked.body)
  assert.equal(blocked.json().skipped[0].reason, 'referenced')
  await readFile(path.join(mediaRoot, 'vanblog', 'logo.webp'))
})

test('private media has an authenticated listing, preview and reference scan', async (t) => {
  const { app, privateContentRoot, privateMediaRoot } = await service(t)
  const auth = await login(app)
  const digest = 'a'.repeat(64)
  const relative = `aa/aa/${digest}.webp`
  const target = path.join(privateMediaRoot, ...relative.split('/'))
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, await webp(240, 160))
  await writeFile(path.join(privateContentRoot, 'secret.md'), [
    '---',
    'title: 私有文章',
    'slug: secret',
    '---',
    '',
    `![私有图](/private-media/${relative})`,
    '',
  ].join('\n'))

  const listing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library?store=private',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(listing.statusCode, 200, listing.body)
  const items = listing.json().items as Array<{ url: string; preview: string }>
  assert.equal(items.length, 1)
  assert.equal(items[0]?.url, `/private-media/${relative}`)
  assert.equal(items[0]?.preview, `/api/v1/admin/private-media/${digest}/file`)

  const preview = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/private-media/${digest}/file`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(preview.statusCode, 200)
  assert.equal(preview.headers['content-type'], 'image/webp')
  assert.match(String(preview.headers['cache-control']), /no-store/)

  const anonymousPreview = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/private-media/${digest}/file`,
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymousPreview.statusCode, 401)

  const scan = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/media/library/usage?store=private',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(scan.statusCode, 200, scan.body)
  assert.equal(scan.json().orphanCount, 0)
  assert.deepEqual(scan.json().references[`/private-media/${relative}`], [{ store: 'private', file: 'secret.md' }])

  const info = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/media/library/info?store=private&url=${encodeURIComponent(`/private-media/${relative}`)}`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(info.statusCode, 200, info.body)
  assert.equal(info.json().item.width, 240)
  assert.equal(info.json().item.references.length, 1)
})
