import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildApp } from '../src/app'

async function service(t: test.TestContext) {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-service-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
  })
  t.after(async () => {
    await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })
  return app
}

test('health endpoint applies baseline security headers', async (t) => {
  const app = await service(t)
  const response = await app.inject({ method: 'GET', url: '/api/v1/health' })
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['x-content-type-options'], 'nosniff')
  assert.equal(response.headers['x-frame-options'], 'DENY')
  assert.match(response.headers['content-security-policy'] ?? '', /frame-ancestors 'none'/)
})

test('view mutations reject missing, cross-origin and non-same-origin browser requests', async (t) => {
  const app = await service(t)
  const baseHeaders = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    'x-northframe-client': 'public',
  }
  const missingOrigin = await app.inject({
    method: 'POST',
    url: '/api/v1/views/build-with-intent',
    headers: { 'x-northframe-client': 'public' },
    payload: {},
  })
  assert.equal(missingOrigin.statusCode, 403)

  const crossOrigin = await app.inject({
    method: 'POST',
    url: '/api/v1/views/build-with-intent',
    headers: {
      ...baseHeaders,
      origin: 'https://attacker.invalid',
    },
    payload: {},
  })
  assert.equal(crossOrigin.statusCode, 403)

  for (const fetchSite of ['cross-site', 'same-site', 'none']) {
    const rejected = await app.inject({
      method: 'POST',
      url: '/api/v1/views/build-with-intent',
      headers: { ...baseHeaders, 'sec-fetch-site': fetchSite },
      payload: {},
    })
    assert.equal(rejected.statusCode, 403, fetchSite)
  }
  const sameOrigin = await app.inject({
    method: 'POST',
    url: '/api/v1/views/build-with-intent',
    headers: { ...baseHeaders, 'sec-fetch-site': 'same-origin' },
    payload: {},
  })
  assert.equal(sameOrigin.statusCode, 200)
})

test('view counter is parameterized, bounded per article, and hides non-public slugs', async (t) => {
  const app = await service(t)
  const request = (slug: string) => app.inject({
    method: 'POST',
    url: `/api/v1/views/${encodeURIComponent(slug)}`,
    remoteAddress: '127.0.0.1',
    headers: {
      origin: 'http://localhost:3000',
      'x-northframe-client': 'public',
    },
    payload: {},
  })

  const first = await request('build-with-intent')
  assert.equal(first.statusCode, 200)
  assert.equal(first.json().views, 1)
  const duplicate = await request('build-with-intent')
  assert.equal(duplicate.statusCode, 200)
  assert.equal(duplicate.json().views, 1)
  assert.equal(duplicate.json().duplicate, true)
  assert.equal((await request('private-canary')).statusCode, 404)
  assert.equal((await request("../storage/northframe.db")).statusCode, 404)
})

test('public HTML 404 requests receive the static 404 page while APIs keep JSON', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-404-'))
  const webOutputRoot = path.join(root, 'web')
  await mkdir(webOutputRoot, { recursive: true })
  await writeFile(path.join(webOutputRoot, '404.html'), '<!doctype html><html><body><h1>Lost page</h1></body></html>')
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_WEB_OUTPUT_ROOT: webOutputRoot,
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })

  const html = await app.inject({
    method: 'GET',
    url: '/does-not-exist',
    headers: { host: 'localhost:3000', accept: 'text/html' },
  })
  assert.equal(html.statusCode, 404)
  assert.match(String(html.headers['content-type']), /text\/html/)
  assert.match(html.body, /Lost page/)
  assert.match(String(html.headers['content-security-policy']), /script-src 'self'/)
  assert.equal(html.headers['x-content-type-options'], 'nosniff')

  const api = await app.inject({
    method: 'GET',
    url: '/api/v1/unknown',
    headers: { host: 'localhost:3000', accept: 'text/html' },
  })
  assert.equal(api.statusCode, 404)
  assert.deepEqual(api.json(), { error: 'Not found' })
})
