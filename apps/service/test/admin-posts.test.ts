import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-admin-posts-'))
  const publicRoot = path.join(root, 'public')
  const postsDir = path.join(publicRoot, 'posts')
  await mkdir(postsDir, { recursive: true })
  await writeFile(path.join(postsDir, 'first.md'), [
    '---',
    'title: 第一篇文章',
    'slug: first',
    'summary: 第一篇文章的导语',
    'publishedAt: 2026-01-01T00:00:00.000Z',
    'updatedAt: 2026-02-01T00:00:00.000Z',
    'category: 电子',
    'tags: ["STM32", "硬件"]',
    'cover: /media/aa/bb/cover.webp',
    'top: 2',
    'template: metro-technical',
    'visibility: public',
    '---',
    '',
    '正文。',
    '',
  ].join('\n'))
  await writeFile(path.join(postsDir, 'second.md'), [
    '---',
    'title: 第二篇文章',
    'slug: second',
    'summary: 第二篇文章的导语',
    'publishedAt: 2026-03-01T00:00:00.000Z',
    'category: 生活',
    'tags: []',
    'visibility: unlisted',
    '---',
    '',
    '正文。',
    '',
  ].join('\n'))

  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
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
  return { app }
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

test('the article inventory lists published metadata newest first', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/posts',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(response.statusCode, 200, response.body)
  assert.match(String(response.headers['cache-control']), /no-store/)

  const body = response.json() as { posts: Array<Record<string, unknown>> }
  assert.equal(body.posts.length, 2)
  assert.deepEqual(body.posts.map((post) => post.slug), ['second', 'first'])

  const [second, first] = body.posts
  assert.equal(second?.visibility, 'unlisted')
  assert.equal(second?.updatedAt, null)

  assert.equal(first?.title, '第一篇文章')
  assert.equal(first?.category, '电子')
  assert.deepEqual(first?.tags, ['STM32', '硬件'])
  assert.equal(first?.cover, '/media/aa/bb/cover.webp')
  assert.equal(first?.top, 2)
  assert.equal(typeof first?.views, 'number')
})

test('the article inventory requires an admin session and the admin host', async (t) => {
  const { app } = await service(t)

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/posts',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)

  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/posts',
    headers: originHeaders('http://localhost:3000'),
  })
  assert.equal(publicHost.statusCode, 404)
})
