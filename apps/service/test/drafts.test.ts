import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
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

async function service(t: test.TestContext, options: { publicContentRoot?: string } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-drafts-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
    ...(options.publicContentRoot ? { NORTHFRAME_PUBLIC_CONTENT_ROOT: options.publicContentRoot } : {}),
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, draftsRoot: path.join(root, 'drafts') }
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

function writeHeaders(auth: { cookie: string; csrfToken: string }, ifMatch?: string) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    ...(ifMatch ? { 'if-match': `"${ifMatch}"` } : {}),
  }
}

test('draft lifecycle enforces revisions, conflicts and deletion preconditions', async (t) => {
  const { app, draftsRoot } = await service(t)
  const auth = await login(app)
  const content = '---\ntitle: 第一篇草稿\n---\n\n# 草稿正文\n\n未完成的段落。\n'

  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth),
    payload: { content },
  })
  assert.equal(created.statusCode, 200, created.body)
  const createdDigest = created.json().digest as string
  assert.match(createdDigest, /^[a-f0-9]{64}$/)
  assert.equal(created.headers.etag, `"${createdDigest}"`)
  assert.match(String(created.headers['cache-control']), /no-store/)

  // Creating over an existing draft is a conflict, never an overwrite.
  const recreate = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth),
    payload: { content: 'replacement' },
  })
  assert.equal(recreate.statusCode, 409)
  assert.equal(recreate.json().currentDigest, createdDigest)

  const read = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/first-draft',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  // A valid session cookie is required for reads.
  assert.equal(read.statusCode, 401)
  const authorizedRead = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/first-draft',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(authorizedRead.statusCode, 200)
  assert.equal(authorizedRead.json().content, content)
  assert.equal(authorizedRead.json().digest, createdDigest)
  assert.equal(authorizedRead.headers.etag, `"${createdDigest}"`)

  const staleSave = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth, '0'.repeat(64)),
    payload: { content: 'stale overwrite' },
  })
  assert.equal(staleSave.statusCode, 409)
  assert.equal(staleSave.json().currentDigest, createdDigest)

  const updated = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth, createdDigest),
    payload: { content: `${content}\n继续写作。\n` },
  })
  assert.equal(updated.statusCode, 200, updated.body)
  const updatedDigest = updated.json().digest as string
  assert.notEqual(updatedDigest, createdDigest)

  const list = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(list.statusCode, 200)
  const summaries = list.json().drafts as Array<{ slug: string; title: string | null }>
  assert.equal(summaries.length, 1)
  assert.equal(summaries[0]?.slug, 'first-draft')
  assert.equal(summaries[0]?.title, '第一篇草稿')

  const deleteWithoutPrecondition = await app.inject({
    method: 'DELETE',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth),
  })
  assert.equal(deleteWithoutPrecondition.statusCode, 400)

  const staleDelete = await app.inject({
    method: 'DELETE',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth, createdDigest),
  })
  assert.equal(staleDelete.statusCode, 409)

  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/v1/admin/drafts/first-draft',
    headers: writeHeaders(auth, updatedDigest),
  })
  assert.equal(removed.statusCode, 204)

  const missing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/first-draft',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(missing.statusCode, 404)

  // Temp files from atomic writes never leak into the store.
  const files = await readdir(draftsRoot)
  assert.deepEqual(files.filter((name) => name.endsWith('.tmp')), [])
})

test('draft mutations require CSRF and stay on the admin hostname', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const noCsrf = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/csrf-check',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
    payload: { content: 'x' },
  })
  assert.equal(noCsrf.statusCode, 403)

  const unauthenticated = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/csrf-check',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { content: 'x' },
  })
  assert.equal(unauthenticated.statusCode, 401)

  const onPublicHost = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/csrf-check',
    headers: {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
    },
    payload: { content: 'x' },
  })
  assert.equal(onPublicHost.statusCode, 404)

  // The rejected public-host mutation must not have created anything.
  const missing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/csrf-check',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(missing.statusCode, 404)

  // Custom not-found/error handlers must run before static plugin registration.
  const unknownRoute = await app.inject({
    method: 'GET',
    url: '/api/v1/definitely-not-a-route',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(unknownRoute.statusCode, 404)
  assert.deepEqual(unknownRoute.json(), { error: 'Not found' })
})

test('draft slugs and payloads are bounded', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  for (const slug of ['Bad-Slug', 'bad_slug', '-leading-hyphen', 'a'.repeat(81)]) {
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/drafts/${slug}`,
      headers: writeHeaders(auth),
      payload: { content: 'x' },
    })
    assert.equal(response.statusCode, 400, slug)
  }

  const invalidUtf8 = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/encoding',
    headers: writeHeaders(auth),
    payload: { content: 'broken � text' },
  })
  assert.equal(invalidUtf8.statusCode, 400)

  // Character count stays under the JSON schema cap, but UTF-8 bytes exceed 2 MiB.
  const oversized = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/too-large',
    headers: writeHeaders(auth),
    payload: { content: '中'.repeat(800_000) },
  })
  assert.equal(oversized.statusCode, 413)
})

test('concurrent saves with the same base revision produce exactly one winner', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/race',
    headers: writeHeaders(auth),
    payload: { content: 'base' },
  })
  assert.equal(created.statusCode, 200)
  const baseDigest = created.json().digest as string

  const [first, second] = await Promise.all([
    app.inject({
      method: 'PUT',
      url: '/api/v1/admin/drafts/race',
      headers: writeHeaders(auth, baseDigest),
      payload: { content: 'writer-one' },
    }),
    app.inject({
      method: 'PUT',
      url: '/api/v1/admin/drafts/race',
      headers: writeHeaders(auth, baseDigest),
      payload: { content: 'writer-two' },
    }),
  ])
  const statuses = [first.statusCode, second.statusCode].sort()
  assert.deepEqual(statuses, [200, 409])

  const winner = first.statusCode === 200 ? 'writer-one' : 'writer-two'
  const final = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/race',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(final.json().content, winner)
})

test('promotion validates the full public schema and copies into the public store', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-promote-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const publicRoot = path.join(root, 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  const { app } = await service(t, { publicContentRoot: publicRoot })
  const auth = await login(app)

  // Incomplete front matter is a 400 and creates nothing.
  await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/incomplete',
    headers: writeHeaders(auth),
    payload: { content: '---\ntitle: 只有标题\n---\n\n正文。\n' },
  })
  const rejected = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/incomplete/promote',
    headers: writeHeaders(auth),
  })
  assert.equal(rejected.statusCode, 400)
  assert.match(rejected.body, /not publishable/)

  const complete = [
    '---',
    'title: 完整草稿',
    'slug: complete-draft',
    'summary: 摘要',
    'publishedAt: 2026-12-05T12:00:00+08:00',
    'category: 工程',
    'tags: []',
    'top: 0',
    'visibility: public',
    '---',
    '',
    '# 正文',
    '',
  ].join('\n')
  await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/complete-draft',
    headers: writeHeaders(auth),
    payload: { content: complete },
  })
  const promoted = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/complete-draft/promote',
    headers: writeHeaders(auth),
  })
  assert.equal(promoted.statusCode, 200, promoted.body)
  assert.equal(promoted.json().promoted, true)
  assert.match(promoted.json().digest, /^[a-f0-9]{64}$/)
  // Exact bytes land in the public store.
  assert.equal(await readFile(path.join(publicRoot, 'posts', 'complete-draft.md'), 'utf8'), complete)

  // The draft remains as the working copy.
  const stillThere = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts/complete-draft',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(stillThere.statusCode, 200)

  const missing = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/does-not-exist/promote',
    headers: writeHeaders(auth),
  })
  assert.equal(missing.statusCode, 404)
})

test('promoting over a published article requires its digest and snapshots revisions', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-promote-existing-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const publicRoot = path.join(root, 'content', 'public')
  const revisionsRoot = path.join(root, 'content', 'revisions', 'same-slug')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  const publishedContent = [
    '---',
    'title: 线上版本',
    'slug: same-slug',
    'summary: 线上已经发布并被编辑过的版本。',
    'publishedAt: 2026-12-01T08:00:00+08:00',
    'category: 测试',
    'tags: []',
    'top: 0',
    'visibility: public',
    '---',
    '',
    '线上正文。',
    '',
  ].join('\n')
  await writeFile(path.join(publicRoot, 'posts', 'same-slug.md'), publishedContent)
  const { app } = await service(t, { publicContentRoot: publicRoot })
  const auth = await login(app)
  const draftContent = publishedContent.replace('线上版本', '草稿版本').replace('线上正文。', '草稿正文。')
  await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/same-slug',
    headers: writeHeaders(auth),
    payload: { content: draftContent },
  })

  // Without If-Match the promotion is a conflict and nothing changes.
  const unconfirmed = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/same-slug/promote',
    headers: writeHeaders(auth),
  })
  assert.equal(unconfirmed.statusCode, 409, unconfirmed.body)
  assert.match(unconfirmed.json().currentDigest, /^[a-f0-9]{64}$/)
  assert.equal(await readFile(path.join(publicRoot, 'posts', 'same-slug.md'), 'utf8'), publishedContent)

  const stale = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/same-slug/promote',
    headers: writeHeaders(auth, '0'.repeat(64)),
  })
  assert.equal(stale.statusCode, 409)

  const confirmed = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/same-slug/promote',
    headers: writeHeaders(auth, unconfirmed.json().currentDigest),
  })
  assert.equal(confirmed.statusCode, 200, confirmed.body)
  assert.equal(await readFile(path.join(publicRoot, 'posts', 'same-slug.md'), 'utf8'), draftContent)
  const revisions = await readdir(revisionsRoot)
  assert.equal(revisions.length, 1)
  assert.equal(await readFile(path.join(revisionsRoot, revisions[0]!), 'utf8'), publishedContent)
})

test('the draft list ignores foreign files and exposes no other directories', async (t) => {  const { app, draftsRoot } = await service(t)
  const auth = await login(app)
  await mkdir(draftsRoot, { recursive: true })
  await writeFile(path.join(draftsRoot, 'notes.txt'), 'not a draft')
  await writeFile(path.join(draftsRoot, 'Invalid_Slug.md'), 'not a draft')
  await writeFile(path.join(draftsRoot, '.hidden.tmp'), 'temporary')
  await writeFile(path.join(draftsRoot, 'valid-draft.md'), 'no front matter yet')

  const list = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/drafts',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(list.statusCode, 200)
  const slugs = (list.json().drafts as Array<{ slug: string }>).map((draft) => draft.slug)
  assert.deepEqual(slugs, ['valid-draft'])

  const titleless = list.json().drafts[0] as { title: string | null }
  assert.equal(titleless.title, null)
})
