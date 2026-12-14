import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'

interface RevisionSummary {
  name: string
  bytes: number
  modifiedAt: string
}

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

function articleSource(slug: string, body = 'Base body.') {
  return [
    '---',
    'title: Published article',
    `slug: ${slug}`,
    'summary: A complete article summary',
    'publishedAt: 2026-12-14T09:30:00+08:00',
    'category: Engineering',
    'tags: []',
    'top: 0',
    'visibility: public',
    'template: metro-technical',
    '---',
    '',
    '# Published heading',
    '',
    body,
    '',
  ].join('\n')
}

function digestOf(content: string) {
  return createHash('sha256').update(content).digest('hex')
}

async function service(t: test.TestContext, slug = 'hello-world') {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-revisions-'))
  const publicContentRoot = path.join(root, 'content', 'public')
  const draftsRoot = path.join(root, 'content', 'drafts')
  const postsRoot = path.join(publicContentRoot, 'posts')
  const revisionsRoot = path.join(root, 'content', 'revisions', slug)
  const source = articleSource(slug)
  await mkdir(postsRoot, { recursive: true })
  await writeFile(path.join(postsRoot, `${slug}.md`), source)

  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_DRAFTS_ROOT: draftsRoot,
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicContentRoot,
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'content', 'private'),
    NORTHFRAME_WEB_OUTPUT_ROOT: path.join(root, 'web'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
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
    slug,
    source,
    digest: digestOf(source),
    publicContentRoot,
    postsRoot,
    revisionsRoot,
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

function readHeaders(auth: { cookie: string }) {
  return { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie }
}

function writeHeaders(auth: { cookie: string; csrfToken: string }, ifMatch?: string) {
  return {
    ...readHeaders(auth),
    'x-csrf-token': auth.csrfToken,
    ...(ifMatch ? { 'if-match': `"${ifMatch}"` } : {}),
  }
}

test('revision lists are newest-name first and include regular file metadata', async (t) => {
  const { app, slug, source, digest, revisionsRoot } = await service(t)
  const auth = await login(app)
  const first = articleSource(slug, 'First update')
  const second = articleSource(slug, 'Second update')

  const firstSave = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: first },
  })
  assert.equal(firstSave.statusCode, 200, firstSave.body)
  const secondSave = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, firstSave.json().digest),
    payload: { content: second },
  })
  assert.equal(secondSave.statusCode, 200, secondSave.body)

  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  assert.equal(response.statusCode, 200, response.body)
  assert.match(String(response.headers['cache-control']), /no-store/)
  const revisions = response.json().revisions as RevisionSummary[]
  assert.equal(revisions.length, 2)
  const names = revisions.map((revision) => revision.name)
  assert.deepEqual(names, [...names].sort().reverse())

  const contents = new Set<string>()
  for (const revision of revisions) {
    assert.match(revision.name, /\.md$/)
    assert.equal(new Date(revision.modifiedAt).toISOString(), revision.modifiedAt)
    const data = await readFile(path.join(revisionsRoot, revision.name))
    assert.equal(revision.bytes, data.length)
    contents.add(data.toString('utf8'))
  }
  assert.deepEqual(contents, new Set([source, first]))

  const missingArticle = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/posts/not-published/revisions',
    headers: readHeaders(auth),
  })
  assert.equal(missingArticle.statusCode, 200, missingArticle.body)
  assert.deepEqual(missingArticle.json(), { revisions: [] })
})

test('revision reads return exact bytes and reject unknown or escaping names', async (t) => {
  const { app, root, slug, source, digest } = await service(t)
  const auth = await login(app)
  const save = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: articleSource(slug, 'Updated body') },
  })
  assert.equal(save.statusCode, 200, save.body)
  const list = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  const name = (list.json().revisions as RevisionSummary[])[0]?.name
  assert.ok(name)

  const read = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions/${encodeURIComponent(name)}`,
    headers: readHeaders(auth),
  })
  assert.equal(read.statusCode, 200, read.body)
  assert.deepEqual(read.json(), { content: source, digest: digestOf(source) })
  assert.match(String(read.headers['cache-control']), /no-store/)

  const unknown = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions/does-not-exist.md`,
    headers: readHeaders(auth),
  })
  assert.equal(unknown.statusCode, 404)

  const outside = path.join(root, 'content', 'revisions', 'outside.md')
  const outsideContent = articleSource(slug, 'Outside revision sentinel')
  await writeFile(outside, outsideContent)
  const traversal = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions/..%2Foutside.md`,
    headers: readHeaders(auth),
  })
  assert.ok([400, 404].includes(traversal.statusCode), `${traversal.statusCode}: ${traversal.body}`)
  assert.ok(!traversal.body.includes('Outside revision sentinel'))
  assert.equal(await readFile(outside, 'utf8'), outsideContent)
})

test('restore returns the old digest and snapshots the pre-restore article', async (t) => {
  const { app, slug, source, digest, postsRoot, revisionsRoot } = await service(t)
  const auth = await login(app)
  const first = articleSource(slug, 'First update')
  const second = articleSource(slug, 'Second update')
  const firstSave = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: first },
  })
  assert.equal(firstSave.statusCode, 200, firstSave.body)
  const secondSave = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, firstSave.json().digest),
    payload: { content: second },
  })
  assert.equal(secondSave.statusCode, 200, secondSave.body)

  const beforeResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  const before = beforeResponse.json().revisions as RevisionSummary[]
  const target = before.at(-1)
  assert.ok(target)
  assert.equal(await readFile(path.join(revisionsRoot, target.name), 'utf8'), source)

  const restored = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/posts/${slug}/revisions/${encodeURIComponent(target.name)}/restore`,
    headers: writeHeaders(auth, secondSave.json().digest),
  })
  assert.equal(restored.statusCode, 200, restored.body)
  assert.deepEqual(restored.json(), { digest: digestOf(source) })
  assert.equal(restored.headers.etag, `"${digestOf(source)}"`)
  assert.match(String(restored.headers['cache-control']), /no-store/)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), source)

  const afterResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  const after = afterResponse.json().revisions as RevisionSummary[]
  assert.equal(after.length, before.length + 1)
  const beforeNames = new Set(before.map((revision) => revision.name))
  const newSnapshots = after.filter((revision) => !beforeNames.has(revision.name))
  assert.equal(newSnapshots.length, 1)
  assert.equal(await readFile(path.join(revisionsRoot, newSnapshots[0]!.name), 'utf8'), second)
})

test('restore enforces the current If-Match digest without side effects on failure', async (t) => {
  const { app, slug, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const updated = articleSource(slug, 'Current body')
  const save = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: updated },
  })
  assert.equal(save.statusCode, 200, save.body)
  const currentDigest = save.json().digest as string
  const list = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  const name = (list.json().revisions as RevisionSummary[])[0]?.name
  assert.ok(name)
  const url = `/api/v1/admin/posts/${slug}/revisions/${encodeURIComponent(name)}/restore`

  const stale = await app.inject({
    method: 'POST',
    url,
    headers: writeHeaders(auth, '0'.repeat(64)),
  })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().currentDigest, currentDigest)
  assert.match(stale.json().error, /changed/)
  assert.match(String(stale.headers['cache-control']), /no-store/)

  const missing = await app.inject({
    method: 'POST',
    url,
    headers: writeHeaders(auth),
  })
  assert.equal(missing.statusCode, 400)
  const malformed = await app.inject({
    method: 'POST',
    url,
    headers: { ...writeHeaders(auth), 'if-match': 'not-a-digest' },
  })
  assert.equal(malformed.statusCode, 400)

  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), updated)
  const after = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  assert.equal((after.json().revisions as RevisionSummary[]).length, 1)
})

test('revision APIs retain anonymous, public-host and restore CSRF boundaries', async (t) => {
  const { app, slug, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const updated = articleSource(slug, 'Current body')
  const save = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: updated },
  })
  assert.equal(save.statusCode, 200, save.body)
  const currentDigest = save.json().digest as string
  const list = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}/revisions`,
    headers: readHeaders(auth),
  })
  const name = (list.json().revisions as RevisionSummary[])[0]?.name
  assert.ok(name)
  const listUrl = `/api/v1/admin/posts/${slug}/revisions`
  const readUrl = `${listUrl}/${encodeURIComponent(name)}`
  const restoreUrl = `${readUrl}/restore`

  for (const url of [listUrl, readUrl]) {
    const anonymous = await app.inject({
      method: 'GET',
      url,
      headers: originHeaders(ADMIN_ORIGIN),
    })
    assert.equal(anonymous.statusCode, 401)
  }
  const anonymousRestore = await app.inject({
    method: 'POST',
    url: restoreUrl,
    headers: { ...originHeaders(ADMIN_ORIGIN), 'if-match': `"${currentDigest}"` },
  })
  assert.equal(anonymousRestore.statusCode, 401)

  for (const url of [listUrl, readUrl]) {
    const onPublicHost = await app.inject({
      method: 'GET',
      url,
      headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: auth.cookie },
    })
    assert.equal(onPublicHost.statusCode, 404)
  }
  const publicRestore = await app.inject({
    method: 'POST',
    url: restoreUrl,
    headers: {
      ...originHeaders(PUBLIC_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'if-match': `"${currentDigest}"`,
    },
  })
  assert.equal(publicRestore.statusCode, 404)

  const noCsrf = await app.inject({
    method: 'POST',
    url: restoreUrl,
    headers: { ...readHeaders(auth), 'if-match': `"${currentDigest}"` },
  })
  assert.equal(noCsrf.statusCode, 403)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), updated)
})
