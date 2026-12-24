import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'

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
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-articles-'))
  const publicContentRoot = path.join(root, 'content', 'public')
  const draftsRoot = path.join(root, 'content', 'drafts')
  const postsRoot = path.join(publicContentRoot, 'posts')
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
    draftsRoot,
    postsRoot,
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

async function assertMissing(filePath: string) {
  await assert.rejects(lstat(filePath), (error) => {
    assert.equal((error as NodeJS.ErrnoException).code, 'ENOENT')
    return true
  })
}

test('published article reads return exact content and require the admin boundary', async (t) => {
  const { app, slug, source, digest } = await service(t)
  const auth = await login(app)

  const read = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}`,
    headers: readHeaders(auth),
  })
  assert.equal(read.statusCode, 200, read.body)
  assert.deepEqual(read.json(), { content: source, digest })
  assert.equal(read.headers.etag, `"${digest}"`)
  assert.match(String(read.headers['cache-control']), /no-store/)

  const missing = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/posts/not-published',
    headers: readHeaders(auth),
  })
  assert.equal(missing.statusCode, 404)

  const anonymous = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}`,
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)
  assert.match(String(anonymous.headers['cache-control']), /no-store/)

  const onPublicHost = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/posts/${slug}`,
    headers: { ...originHeaders(PUBLIC_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(onPublicHost.statusCode, 404)
  assert.match(String(onPublicHost.headers['cache-control']), /no-store/)
})

test('article mutations require CSRF and never run on the public host', async (t) => {
  const { app, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)

  const noCsrf = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...readHeaders(auth),
      'if-match': `"${digest}"`,
    },
    payload: { content: articleSource(slug, 'Must not be written.') },
  })
  assert.equal(noCsrf.statusCode, 403)

  const onPublicHost = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...originHeaders(PUBLIC_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'if-match': `"${digest}"`,
    },
    payload: { content: articleSource(slug, 'Must not be written either.') },
  })
  assert.equal(onPublicHost.statusCode, 404)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), source)
})

test('PUT atomically replaces an article and snapshots the previous bytes', async (t) => {
  const { app, root, slug, source, postsRoot } = await service(t)
  const auth = await login(app)
  const updated = articleSource(slug, 'Updated body.\n\nA second paragraph.')

  const response = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...writeHeaders(auth),
      'if-match': `W/"${digestOf(source)}"`,
    },
    payload: { content: updated },
  })
  assert.equal(response.statusCode, 200, response.body)
  const digest = response.json().digest as string
  assert.equal(digest, digestOf(updated))
  assert.deepEqual(response.json(), { digest })
  assert.equal(response.headers.etag, `"${digest}"`)
  assert.match(String(response.headers['cache-control']), /no-store/)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), updated)

  const revisionsRoot = path.join(root, 'content', 'revisions', slug)
  const snapshots = (await readdir(revisionsRoot)).filter((name) => name.endsWith('.md'))
  assert.ok(snapshots.length >= 1)
  assert.match(snapshots[0] ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.md$/)
  assert.equal(await readFile(path.join(revisionsRoot, snapshots[0]!), 'utf8'), source)
  assert.deepEqual((await readdir(postsRoot)).filter((name) => name.endsWith('.tmp')), [])
})

test('PUT enforces If-Match and returns the current digest on conflicts', async (t) => {
  const { app, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const updated = articleSource(slug, 'Replacement')

  const stale = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, '0'.repeat(64)),
    payload: { content: updated },
  })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().currentDigest, digest)
  assert.match(String(stale.headers['cache-control']), /no-store/)

  const missing = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth),
    payload: { content: updated },
  })
  assert.equal(missing.statusCode, 400)

  const malformed = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: { ...writeHeaders(auth), 'if-match': 'not-a-digest' },
    payload: { content: updated },
  })
  assert.equal(malformed.statusCode, 400)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), source)
})

test('PUT validates the complete public schema, filename parity and UTF-8', async (t) => {
  const { app, root, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const missingSummary = source.split('\n').filter((line) => !line.startsWith('summary:')).join('\n')
  const invalidTemplate = source.replace('template: metro-technical', 'template: unknown-template')
  const mismatchedSlug = source.replace(`slug: ${slug}`, 'slug: another-slug')

  for (const content of [missingSummary, invalidTemplate, mismatchedSlug]) {
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/posts/${slug}`,
      headers: writeHeaders(auth, digest),
      payload: { content },
    })
    assert.equal(response.statusCode, 422, response.body)
    assert.match(response.json().error, /not publishable/)
  }

  const invalidUtf8 = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
    payload: { content: articleSource(slug, 'Broken \uFFFD text') },
  })
  assert.equal(invalidUtf8.statusCode, 400)

  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), source)
  await assertMissing(path.join(root, 'content', 'revisions', slug))
})

test('PUT accepts gzip-encoded JSON and falls back cleanly for bad encodings', async (t) => {
  const { app, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const updated = articleSource(slug, 'Compressed body update.\n\n' + '长文内容'.repeat(1500))

  const compressed = gzipSync(JSON.stringify({ content: updated }))
  const response = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...writeHeaders(auth, digest),
      'content-type': 'application/json',
      'content-encoding': 'gzip',
    },
    payload: compressed,
  })
  assert.equal(response.statusCode, 200, response.body)
  assert.equal(response.json().digest, digestOf(updated))
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), updated)

  const unsupported = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...writeHeaders(auth, digestOf(updated)),
      'content-type': 'application/json',
      'content-encoding': 'br',
    },
    payload: compressed,
  })
  assert.equal(unsupported.statusCode, 415)

  const malformed = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...writeHeaders(auth, digestOf(updated)),
      'content-type': 'application/json',
      'content-encoding': 'gzip',
    },
    payload: Buffer.from('not gzip bytes'),
  })
  assert.equal(malformed.statusCode, 400)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), updated)
})

test('gzip article saves still enforce the decompressed body limit', async (t) => {
  const { app, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const bomb = gzipSync(JSON.stringify({ content: 'a'.repeat(3 * 1024 * 1024) }))
  const response = await app.inject({
    method: 'PUT',
    url: `/api/v1/admin/posts/${slug}`,
    headers: {
      ...writeHeaders(auth, digest),
      'content-type': 'application/json',
      'content-encoding': 'gzip',
    },
    payload: bomb,
  })
  assert.equal(response.statusCode, 413)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), source)
})

test('concurrent article saves with one base digest have exactly one winner', async (t) => {
  const { app, slug, digest, postsRoot } = await service(t)
  const auth = await login(app)
  const writerOne = articleSource(slug, 'Writer one')
  const writerTwo = articleSource(slug, 'Writer two')

  const [first, second] = await Promise.all([
    app.inject({
      method: 'PUT',
      url: `/api/v1/admin/posts/${slug}`,
      headers: writeHeaders(auth, digest),
      payload: { content: writerOne },
    }),
    app.inject({
      method: 'PUT',
      url: `/api/v1/admin/posts/${slug}`,
      headers: writeHeaders(auth, digest),
      payload: { content: writerTwo },
    }),
  ])
  assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 409])
  const winner = first.statusCode === 200 ? first : second
  const loser = first.statusCode === 200 ? second : first
  const winnerContent = first.statusCode === 200 ? writerOne : writerTwo
  assert.equal(loser.json().currentDigest, winner.json().digest)
  assert.equal(await readFile(path.join(postsRoot, `${slug}.md`), 'utf8'), winnerContent)
})

test('unpublish creates a draft before removing the public file and never overwrites', async (t) => {
  const { app, slug, source, digest, postsRoot, draftsRoot } = await service(t)
  const auth = await login(app)

  const unpublished = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/posts/${slug}/unpublish`,
    headers: writeHeaders(auth),
  })
  assert.equal(unpublished.statusCode, 200, unpublished.body)
  assert.deepEqual(unpublished.json(), { slug, digest })
  assert.match(String(unpublished.headers['cache-control']), /no-store/)
  await assertMissing(path.join(postsRoot, `${slug}.md`))
  assert.equal(await readFile(path.join(draftsRoot, `${slug}.md`), 'utf8'), source)

  const missing = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/posts/${slug}/unpublish`,
    headers: writeHeaders(auth),
  })
  assert.equal(missing.statusCode, 404)

  const conflictSlug = 'existing-draft'
  const conflictSource = articleSource(conflictSlug)
  const conflictPublic = path.join(postsRoot, `${conflictSlug}.md`)
  const conflictDraft = path.join(draftsRoot, `${conflictSlug}.md`)
  await writeFile(conflictPublic, conflictSource)
  await writeFile(conflictDraft, 'Keep this draft unchanged')
  const conflict = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/posts/${conflictSlug}/unpublish`,
    headers: writeHeaders(auth),
  })
  assert.equal(conflict.statusCode, 409)
  assert.equal(conflict.json().error, 'A draft with this slug already exists')
  assert.equal(await readFile(conflictDraft, 'utf8'), 'Keep this draft unchanged')
  assert.equal(await readFile(conflictPublic, 'utf8'), conflictSource)
})

test('DELETE moves the exact public file to trash and rejects stale revisions', async (t) => {
  const { app, root, slug, source, digest, postsRoot } = await service(t)
  const auth = await login(app)

  const stale = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, '0'.repeat(64)),
  })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().currentDigest, digest)

  const missingPrecondition = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth),
  })
  assert.equal(missingPrecondition.statusCode, 400)

  const removed = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/posts/${slug}`,
    headers: writeHeaders(auth, digest),
  })
  assert.equal(removed.statusCode, 204, removed.body)
  await assertMissing(path.join(postsRoot, `${slug}.md`))

  const trashRoot = path.join(root, 'content', 'trash')
  const names = (await readdir(trashRoot)).filter((name) => name.endsWith(`-${slug}.md`))
  assert.equal(names.length, 1)
  assert.equal(await readFile(path.join(trashRoot, names[0]!), 'utf8'), source)
})

test('article slugs reject encoded traversal without creating outside files', async (t) => {
  const { app, root, slug, digest, publicContentRoot, postsRoot } = await service(t)
  const auth = await login(app)

  for (const encoded of ['..%2Foutside', '..%5Coutside', '..%2F..%2Foutside']) {
    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/posts/${encoded}`,
      headers: readHeaders(auth),
    })
    assert.ok([400, 404].includes(read.statusCode), `${encoded}: ${read.statusCode}`)

    const write = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/posts/${encoded}`,
      headers: writeHeaders(auth, digest),
      payload: { content: articleSource('outside') },
    })
    assert.ok([400, 404].includes(write.statusCode), `${encoded}: ${write.statusCode}`)
  }

  await assertMissing(path.join(publicContentRoot, 'outside.md'))
  await assertMissing(path.join(root, 'content', 'outside.md'))
  await assertMissing(path.join(root, 'outside.md'))
  assert.deepEqual(await readdir(postsRoot), [`${slug}.md`])
})

test('article snapshots retain only the twenty newest filenames', async (t) => {
  const { app, root, slug, digest: initialDigest } = await service(t)
  const auth = await login(app)
  let digest = initialDigest

  for (let index = 0; index < 21; index += 1) {
    const content = articleSource(slug, `Revision ${index}`)
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/posts/${slug}`,
      headers: writeHeaders(auth, digest),
      payload: { content },
    })
    assert.equal(response.statusCode, 200, response.body)
    digest = response.json().digest
  }

  const revisionsRoot = path.join(root, 'content', 'revisions', slug)
  const snapshots = (await readdir(revisionsRoot)).filter((name) => name.endsWith('.md')).sort()
  assert.equal(snapshots.length, 20)
  assert.equal(await readFile(path.join(revisionsRoot, snapshots[0]!), 'utf8'), articleSource(slug, 'Revision 0'))
  assert.equal(await readFile(path.join(revisionsRoot, snapshots[19]!), 'utf8'), articleSource(slug, 'Revision 19'))
})
