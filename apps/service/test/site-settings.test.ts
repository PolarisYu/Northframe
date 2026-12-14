import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-settings-'))
  const settingsPath = path.join(root, 'content', 'site.yaml')
  await mkdir(path.join(root, 'content', 'public', 'posts'), { recursive: true })
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: path.join(root, 'content', 'public'),
    NORTHFRAME_SITE_SETTINGS_PATH: settingsPath,
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, settingsPath }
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

function changedSettings(name: string) {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.identity.name = name
  settings.identity.description = '新的站点描述，用来验证保存和重新读取。'
  settings.navigation = [{ label: '文章', href: '/posts/' }]
  settings.appearance.accentColor = '#2277aa'
  return settings
}

test('site settings default, create, read and update with ETag protection', async (t) => {
  const { app, settingsPath } = await service(t)
  const auth = await login(app)
  const readHeaders = { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie }

  const initial = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/site-settings',
    headers: readHeaders,
  })
  assert.equal(initial.statusCode, 200, initial.body)
  assert.match(String(initial.headers['cache-control']), /no-store/)
  assert.equal(initial.json().exists, false)
  assert.equal(initial.json().digest, null)
  assert.deepEqual(initial.json().settings, DEFAULT_SITE_SETTINGS)

  const writeHeaders = {
    ...readHeaders,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
  }
  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: writeHeaders,
    payload: { settings: changedSettings('Northframe 设置测试') },
  })
  assert.equal(created.statusCode, 200, created.body)
  assert.equal(created.json().exists, true)
  const digest = created.json().digest as string
  assert.match(digest, /^[a-f0-9]{64}$/)
  const yaml = await readFile(settingsPath, 'utf8')
  assert.match(yaml, /Northframe 设置测试/)
  assert.match(yaml, /accentColor: "#2277aa"/)

  const stale = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: writeHeaders,
    payload: { settings: changedSettings('不能覆盖') },
  })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().currentDigest, digest)

  const external = `${yaml}\n# external edit\n`
  await writeFile(settingsPath, external)
  const conflict = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: { ...writeHeaders, 'if-match': `"${digest}"` },
    payload: { settings: changedSettings('仍然不能覆盖') },
  })
  assert.equal(conflict.statusCode, 409)
  assert.notEqual(conflict.json().currentDigest, digest)

  const reloaded = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/site-settings',
    headers: readHeaders,
  })
  const currentDigest = reloaded.json().digest as string
  const updated = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: { ...writeHeaders, 'if-match': `"${currentDigest}"` },
    payload: { settings: changedSettings('更新成功') },
  })
  assert.equal(updated.statusCode, 200, updated.body)
  assert.equal(updated.json().settings.identity.name, '更新成功')
})

test('site settings validate input and never partially overwrite on failure', async (t) => {
  const { app, settingsPath } = await service(t)
  const auth = await login(app)
  const headers = {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
  }
  const valid = changedSettings('合法设置')
  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers,
    payload: { settings: valid },
  })
  const digest = created.json().digest as string
  const before = await readFile(settingsPath, 'utf8')

  const invalid = structuredClone(valid) as typeof valid & { unexpected?: boolean }
  invalid.unexpected = true
  invalid.identity.name = '不应写入'
  const rejected = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: { ...headers, 'if-match': `"${digest}"` },
    payload: { settings: invalid },
  })
  assert.equal(rejected.statusCode, 400)
  assert.match(rejected.json().error, /unrecognized|unknown/i)
  assert.equal(await readFile(settingsPath, 'utf8'), before)

  const noCsrf = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/site-settings',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'content-type': 'application/json' },
    payload: { settings: valid },
  })
  assert.equal(noCsrf.statusCode, 403)

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/site-settings',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)

  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/site-settings',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)
})

test('malformed YAML is reported instead of silently resetting to defaults', async (t) => {
  const { app, settingsPath } = await service(t)
  const auth = await login(app)
  await writeFile(settingsPath, 'identity:\n  name: first\n  name: duplicate\n', { flag: 'wx' })
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/site-settings',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(response.statusCode, 400)
  assert.match(response.json().error, /unique|duplicate|key/i)
})
