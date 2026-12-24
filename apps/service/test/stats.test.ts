import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

test('aggregate stats combine view counters with public titles, with boundaries enforced', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-stats-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })

  // Record public views through the real counter endpoint. The second request
  // for the same article is a duplicate window hit and does not increment.
  for (const [slug, count] of [['build-with-intent', 2], ['spectrum-notes', 1]] as const) {
    for (let i = 0; i < count; i += 1) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/views/${slug}`,
        headers: { ...originHeaders(PUBLIC_ORIGIN), 'x-northframe-client': 'public' },
        payload: {},
      })
      assert.equal(response.statusCode, 200, response.body)
    }
  }

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  const cookies = (Array.isArray(login.headers['set-cookie']) ? login.headers['set-cookie'] : [login.headers['set-cookie']])
    .map((value) => String(value).split(';', 1)[0]).join('; ')

  const statsResponse = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/stats',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: cookies },
  })
  assert.equal(statsResponse.statusCode, 200, statsResponse.body)
  const stats = statsResponse.json()
  // The demo content set grows; assert against the loaded public posts and the
  // counters recorded above instead of hard-coded totals.
  const publicPosts = stats.publicArticleCount as number
  assert.ok(publicPosts >= 3, `expected at least the three original posts, got ${publicPosts}`)
  assert.equal(stats.totalViews, 2)
  assert.equal(stats.articles.length, publicPosts)
  assert.equal(stats.articles[0].slug, 'build-with-intent')
  assert.equal(stats.articles[0].views, 1)
  assert.equal(typeof stats.articles[0].category, 'string')
  assert.equal(typeof stats.articles[0].publishedAt, 'string')
  assert.ok(Array.isArray(stats.categories) && stats.categories.length >= 1)
  assert.equal(
    stats.categories.reduce((sum: number, category: { articles: number }) => sum + category.articles, 0),
    publicPosts,
  )
  assert.ok(Array.isArray(stats.tags) && stats.tags.length >= 1)
  assert.ok(stats.tags.every((tag: { name: string; articles: number; views: number }) => (
    typeof tag.name === 'string' && tag.articles >= 1 && tag.views >= 0
  )))
  assert.equal(stats.articles[0].title, '把复杂留给构建，把简单留给阅读')
  const spectrum = stats.articles.find((article: { slug: string }) => article.slug === 'spectrum-notes')
  assert.equal(spectrum.views, 1)
  const street = stats.articles.find((article: { slug: string }) => article.slug === 'street-photography')
  assert.equal(street.views, 0)
  assert.equal(street.updatedAt, null)
  assert.match(String(statsResponse.headers['cache-control']), /no-store/)

  const unauthenticated = await app.inject({ method: 'GET', url: '/api/v1/admin/stats', headers: originHeaders(ADMIN_ORIGIN) })
  assert.equal(unauthenticated.statusCode, 401)
  const onPublicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/stats',
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: cookies },
  })
  assert.equal(onPublicHost.statusCode, 404)
})

test('a newly published article accepts views and appears in stats without a restart', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-stats-live-'))
  const publicRoot = path.join(root, 'content', 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'content', 'drafts'),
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

  await writeFile(path.join(publicRoot, 'posts', 'fresh-release.md'), [
    '---',
    'title: 刚发布的文章',
    'slug: fresh-release',
    'summary: 不需要重启服务就能读取阅读量并出现在统计中。',
    'publishedAt: 2026-12-16T08:00:00+08:00',
    'category: 测试',
    'tags: []',
    'top: 0',
    'visibility: public',
    '---',
    '',
    '# 正文',
    '',
  ].join('\n'))

  const view = await app.inject({
    method: 'POST',
    url: '/api/v1/views/fresh-release',
    headers: { ...originHeaders(PUBLIC_ORIGIN), 'x-northframe-client': 'public' },
    payload: {},
  })
  assert.equal(view.statusCode, 200, view.body)
  assert.equal(view.json().views, 1)

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(login.statusCode, 200)
  const cookies = (Array.isArray(login.headers['set-cookie']) ? login.headers['set-cookie'] : [login.headers['set-cookie']])
    .map((value) => String(value).split(';', 1)[0]).join('; ')
  const stats = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/stats',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: cookies },
  })
  assert.equal(stats.statusCode, 200, stats.body)
  assert.equal(stats.json().publicArticleCount, 1)
  assert.equal(stats.json().articles[0].slug, 'fresh-release')
  assert.equal(stats.json().articles[0].title, '刚发布的文章')
  assert.equal(stats.json().articles[0].views, 1)
})
