import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-comments-'))
  const publicRoot = path.join(root, 'content', 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  await writeFile(path.join(publicRoot, 'posts', 'comment-target.md'), [
    '---',
    'title: 评论测试文章',
    'slug: comment-target',
    'summary: 用于评论测试的公开文章，摘要需要足够内容。',
    'publishedAt: 2026-01-01T00:00:00+08:00',
    'category: 测试',
    '---',
    '',
    '正文。',
    '',
  ].join('\n'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicRoot,
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'content', 'drafts'),
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'content', 'private'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PASSWORD),
  })
  t.after(async () => {
    await app.close().catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  return { app, root }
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

function adminHeaders(auth: { cookie: string; csrfToken: string }, withCsrf = true) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    ...(withCsrf ? { 'x-csrf-token': auth.csrfToken } : {}),
    'content-type': 'application/json',
  }
}

function submit(app: FastifyInstance, payload: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'guestbook',
      author: 'Alice',
      body: '第一条留言',
      startedAt: Date.now() - 5_000,
      ...payload,
    },
  })
}

async function approve(app: FastifyInstance, auth: { cookie: string; csrfToken: string }, id: number) {
  const response = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/comments/${id}`,
    headers: adminHeaders(auth),
    payload: { status: 'approved' },
  })
  assert.equal(response.statusCode, 200, response.body)
  return response.json().comment
}

test('public comments stay pending until approved, and replies stay attached', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const empty = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  assert.equal(empty.statusCode, 200)
  assert.deepEqual(empty.json().comments, [])

  const created = await submit(app, { author: 'Alice', body: '第一条留言', website: 'https://example.com' })
  assert.equal(created.statusCode, 201, created.body)
  assert.equal(created.json().accepted, true)
  assert.equal(created.json().status, 'pending')
  const id = created.json().id as number

  const hidden = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  assert.deepEqual(hidden.json().comments, [])

  const pending = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=pending',
    headers: adminHeaders(auth, false),
  })
  assert.equal(pending.statusCode, 200, pending.body)
  assert.equal(pending.json().comments.length, 1)
  assert.equal(pending.json().comments[0].author, 'Alice')
  assert.equal(pending.json().counts.pending, 1)

  const approved = await approve(app, auth, id)
  assert.equal(approved.status, 'approved')

  const visible = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  assert.equal(visible.json().comments.length, 1)
  assert.deepEqual(Object.keys(visible.json().comments[0]).sort(), [
    'author', 'body', 'createdAt', 'id', 'parentId', 'website',
  ])

  const reply = await submit(app, { author: 'Bob', body: '回复 Alice', parentId: id })
  assert.equal(reply.statusCode, 201, reply.body)
  const replyId = reply.json().id as number
  await approve(app, auth, replyId)
  const thread = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  const replyRow = (thread.json().comments as Array<{ id: number; parentId: number | null }>)
    .find((comment) => comment.id === replyId)
  assert.equal(replyRow?.parentId, id)

  const badParent = await submit(app, { parentId: 99999 })
  assert.equal(badParent.statusCode, 400)

  const article = await submit(app, { page: 'comment-target', body: '文章评论' })
  assert.equal(article.statusCode, 201, article.body)
  const unknownPage = await submit(app, { page: 'does-not-exist' })
  assert.equal(unknownPage.statusCode, 404)
})

test('honeypot, timing and blocklist protect the pending queue', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const honeypot = await submit(app, { honeypot: 'bot-filled' })
  assert.equal(honeypot.statusCode, 202, honeypot.body)
  const tooFast = await submit(app, { startedAt: Date.now() })
  assert.equal(tooFast.statusCode, 400)
  assert.match(tooFast.json().error, /过快/)

  const listAfter = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=all',
    headers: adminHeaders(auth, false),
  })
  assert.equal(listAfter.json().counts.total, 0)

  const blocklist = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/comments/blocklist',
    headers: adminHeaders(auth),
    payload: { terms: ['spamword', '  spamword ', '赌场'] },
  })
  assert.equal(blocklist.statusCode, 200, blocklist.body)
  assert.deepEqual(blocklist.json().terms, ['spamword', '赌场'])

  const blocked = await submit(app, { body: 'This contains SPAMWORD in it' })
  assert.equal(blocked.statusCode, 201, blocked.body)
  assert.equal(blocked.json().status, 'rejected')
  const rejected = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=rejected',
    headers: adminHeaders(auth, false),
  })
  assert.equal(rejected.json().comments.length, 1)
  assert.equal(rejected.json().comments[0].status, 'rejected')
  assert.equal(rejected.json().counts.rejected, 1)

  const publicList = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  assert.deepEqual(publicList.json().comments, [])
})

test('public comment input is validated and rate limited', async (t) => {
  const { app } = await service(t)

  assert.equal((await submit(app, { page: '../secret' })).statusCode, 400)
  assert.equal((await submit(app, { author: '' })).statusCode, 400)
  assert.equal((await submit(app, { author: 'x'.repeat(41) })).statusCode, 400)
  assert.equal((await submit(app, { body: 'x'.repeat(2_001) })).statusCode, 400)
  assert.equal((await submit(app, { website: 'http://example.com' })).statusCode, 400)
  assert.equal((await submit(app, { website: 'javascript:alert(1)' })).statusCode, 400)
  assert.equal((await submit(app, { page: 'x'.repeat(81) })).statusCode, 400)

  for (let index = 0; index < 5; index += 1) {
    const response = await submit(app, { body: `评论 ${index}` })
    assert.equal(response.statusCode, 201, response.body)
  }
  const limited = await submit(app, { body: '第六条' })
  assert.equal(limited.statusCode, 429)
  assert.ok(Number(limited.headers['retry-after']) > 0)

  const otherPage = await app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'comment-target',
      author: 'Alice',
      body: '另一个页面',
      startedAt: Date.now() - 5_000,
    },
  })
  // Per-IP global limit (20) still allows this next page.
  assert.equal(otherPage.statusCode, 201, otherPage.body)
})

test('comment reads are rate limited and the pending queue has a hard cap', async (t) => {
  const { app, root } = await service(t)
  for (let index = 0; index < 120; index += 1) {
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/comments?page=guestbook',
      remoteAddress: '198.51.100.20',
      headers: originHeaders(PUBLIC_ORIGIN),
    })
    assert.equal(read.statusCode, 200)
  }
  const limitedRead = await app.inject({
    method: 'GET',
    url: '/api/v1/comments?page=guestbook',
    remoteAddress: '198.51.100.20',
    headers: originHeaders(PUBLIC_ORIGIN),
  })
  assert.equal(limitedRead.statusCode, 429)
  assert.ok(Number(limitedRead.headers['retry-after']) > 0)

  const database = new DatabaseSync(path.join(root, 'storage', 'northframe.db'))
  try {
    database.exec('BEGIN IMMEDIATE')
    const insert = database.prepare(`
      INSERT INTO comments (page, parent_id, author, website, body, status, created_at)
      VALUES ('guestbook', NULL, 'Seed', '', 'pending item', 'pending', ?)
    `)
    for (let index = 0; index < 1_000; index += 1) {
      insert.run(new Date().toISOString())
    }
    database.exec('COMMIT')
  } finally {
    database.close()
  }
  const full = await app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    remoteAddress: '198.51.100.21',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'guestbook',
      author: 'Alice',
      body: 'queue is full',
      startedAt: Date.now() - 5_000,
    },
  })
  assert.equal(full.statusCode, 429)
  assert.match(full.json().error, /队列已满/)
})

test('admin comment IDs and mutation routes enforce strict parsing', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const created = await submit(app)
  assert.equal(created.statusCode, 201)
  const id = created.json().id as number
  const malformed = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/comments/${id}abc`,
    headers: adminHeaders(auth),
    payload: { status: 'approved' },
  })
  assert.equal(malformed.statusCode, 400)
  const unchanged = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=pending',
    headers: adminHeaders(auth, false),
  })
  assert.equal(unchanged.json().comments[0].id, id)
})

test('audit log records mutations without storing request bodies', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)
  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)

  const secretBody = 'SENSITIVE_BODY_CANARY_7c41'
  const submitted = await submit(app, { body: secretBody })
  assert.equal(submitted.statusCode, 201, submitted.body)
  const id = submitted.json().id as number
  await approve(app, auth, id)

  const audit = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit?limit=50',
    headers: adminHeaders(auth, false),
  })
  assert.equal(audit.statusCode, 200, audit.body)
  const entries = audit.json().entries as Array<{
    actor: string
    action: string
    target: string
    created_at: string
  }>
  const actions = entries.map((entry) => entry.action)
  assert.ok(actions.includes('auth.login'))
  assert.ok(actions.includes('comment.submit'))
  assert.ok(actions.includes('comments.status.approved'))
  const loginEntry = entries.find((entry) => entry.action === 'auth.login')
  assert.equal(loginEntry?.actor, 'admin')
  const submittedEntry = entries.find((entry) => entry.action === 'comment.submit')
  assert.equal(submittedEntry?.actor, 'visitor')
  assert.equal(submittedEntry?.target, `guestbook#${id}`)
  assert.ok(!JSON.stringify(entries).includes(secretBody))

  const filtered = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/audit?action=comments.status.approved',
    headers: adminHeaders(auth, false),
  })
  assert.equal(filtered.statusCode, 200)
  assert.equal(filtered.json().entries.length, 1)
  assert.equal(filtered.json().entries[0].target, `#${id}`)
  assert.equal(filtered.json().total, 1)
})

test('admin moderation supports bulk actions, CSRF and host boundaries', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)

  const anonymous = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(anonymous.statusCode, 401)

  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)

  const noCsrf = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/comments/bulk',
    headers: adminHeaders(auth, false),
    payload: { ids: [1], action: 'approve' },
  })
  assert.equal(noCsrf.statusCode, 403)

  const ids: number[] = []
  for (let index = 0; index < 3; index += 1) {
    const response = await submit(app, { body: `待审核 ${index}` })
    assert.equal(response.statusCode, 201, response.body)
    ids.push(response.json().id as number)
  }

  const bulkApprove = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/comments/bulk',
    headers: adminHeaders(auth),
    payload: { ids, action: 'approve' },
  })
  assert.equal(bulkApprove.statusCode, 200, bulkApprove.body)
  assert.equal(bulkApprove.json().updated, 3)

  const bulkReject = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/comments/bulk',
    headers: adminHeaders(auth),
    payload: { ids: ids.slice(0, 2), action: 'reject' },
  })
  assert.equal(bulkReject.json().updated, 2)

  const bulkDelete = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/comments/bulk',
    headers: adminHeaders(auth),
    payload: { ids: [ids[0]!], action: 'delete' },
  })
  assert.equal(bulkDelete.json().updated, 1)

  const counts = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=all',
    headers: adminHeaders(auth, false),
  })
  assert.deepEqual(counts.json().counts, { pending: 0, approved: 1, rejected: 1, total: 2 })

  const blocklistNoCsrf = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/comments/blocklist',
    headers: adminHeaders(auth, false),
    payload: { terms: ['x'] },
  })
  assert.equal(blocklistNoCsrf.statusCode, 403)
})
