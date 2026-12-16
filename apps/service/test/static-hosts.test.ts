import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const adminHash = await hashPassword('test-password-12345')

const INLINE_SCRIPT = 'window.__boot = 1'
const PUBLIC_HTML = `<!doctype html><title>PUBLIC</title><script>${INLINE_SCRIPT}</script>`

async function makeRoots() {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-hosts-'))
  const publicRoot = path.join(root, 'public')
  const adminRoot = path.join(root, 'admin')
  await mkdir(path.join(publicRoot, '_next', 'static'), { recursive: true })
  await mkdir(path.join(adminRoot, 'assets'), { recursive: true })
  await writeFile(path.join(publicRoot, 'index.html'), PUBLIC_HTML)
  // Precompressed siblings exercise the CSP path used for real deployments.
  await writeFile(path.join(publicRoot, 'index.html.gz'), gzipSync(Buffer.from(PUBLIC_HTML)))
  await writeFile(path.join(publicRoot, 'index.html.br'), brotliCompressSync(Buffer.from(PUBLIC_HTML)))
  await writeFile(path.join(publicRoot, '_next', 'static', 'chunk.js'), 'console.log("public")')
  await writeFile(path.join(adminRoot, 'index.html'), '<!doctype html><title>ADMIN</title>')
  await writeFile(path.join(adminRoot, 'assets', 'app.js'), 'console.log("admin")')
  return { root, publicRoot, adminRoot }
}

test('public and admin static roots are isolated by Host', async (t) => {
  const { root, publicRoot, adminRoot } = await makeRoots()
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_WEB_OUTPUT_ROOT: publicRoot,
    NORTHFRAME_ADMIN_OUTPUT_ROOT: adminRoot,
    NORTHFRAME_SERVE_ADMIN_STATIC: 'true',
    NORTHFRAME_PUBLIC_ORIGIN: 'http://public.example',
    NORTHFRAME_ADMIN_ORIGIN: 'http://admin.example',
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })

  const publicHome = await app.inject({ method: 'GET', url: '/', headers: { host: 'public.example' } })
  assert.equal(publicHome.statusCode, 200)
  assert.match(publicHome.body, /PUBLIC/)
  assert.equal(publicHome.headers['cache-control'], 'public, max-age=0, must-revalidate')

  const adminHome = await app.inject({ method: 'GET', url: '/', headers: { host: 'admin.example' } })
  assert.equal(adminHome.statusCode, 200)
  assert.match(adminHome.body, /ADMIN/)
  const adminCsp = String(adminHome.headers['content-security-policy'] ?? '')
  assert.match(adminCsp, /script-src 'self'/)
  assert.match(adminCsp, /img-src 'self' data: blob:/)
  assert.match(adminCsp, /media-src 'self' data: blob:/)
  assert.match(adminCsp, /frame-src 'none'/)
  assert.match(adminCsp, /object-src 'none'/)

  const adminWithPort = await app.inject({ method: 'GET', url: '/', headers: { host: 'admin.example:443' } })
  assert.equal(adminWithPort.statusCode, 200)
  assert.match(adminWithPort.body, /ADMIN/)

  const publicAsset = await app.inject({ method: 'GET', url: '/_next/static/chunk.js', headers: { host: 'public.example' } })
  assert.equal(publicAsset.statusCode, 200)
  assert.match(String(publicAsset.headers['cache-control']), /immutable/)

  const adminAsset = await app.inject({ method: 'GET', url: '/assets/app.js', headers: { host: 'admin.example' } })
  assert.equal(adminAsset.statusCode, 200)
  assert.match(String(adminAsset.headers['cache-control']), /immutable/)

  const adminAssetOnPublic = await app.inject({ method: 'GET', url: '/assets/app.js', headers: { host: 'public.example' } })
  assert.equal(adminAssetOnPublic.statusCode, 404)

  const publicAssetOnAdmin = await app.inject({ method: 'GET', url: '/_next/static/chunk.js', headers: { host: 'admin.example' } })
  assert.equal(publicAssetOnAdmin.statusCode, 404)
})

test('precompressed HTML responses keep the inline-script CSP hashes', async (t) => {
  const { root } = await makeRoots()
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_WEB_OUTPUT_ROOT: path.join(root, 'public'),
    NORTHFRAME_SERVE_ADMIN_STATIC: 'false',
    NORTHFRAME_PUBLIC_ORIGIN: 'http://public.example',
    NORTHFRAME_ADMIN_ORIGIN: 'http://admin.example',
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })

  const hash = createHash('sha256').update(INLINE_SCRIPT).digest('base64')
  for (const encoding of ['gzip', 'br'] as const) {
    const response = await app.inject({
      method: 'GET', url: '/', headers: { host: 'public.example', 'accept-encoding': encoding },
    })
    assert.equal(response.statusCode, 200)
    assert.equal(response.headers['content-encoding'], encoding)
    const csp = String(response.headers['content-security-policy'] ?? '')
    assert.match(csp, /script-src 'self'/)
    assert.ok(csp.includes(`'sha256-${hash}'`), `${encoding} CSP must hash the uncompressed inline script`)
  }
})
