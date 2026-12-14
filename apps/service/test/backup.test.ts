import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, unlink, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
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

async function buildEnv(root: string) {
  return {
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: path.join(root, 'content', 'public'),
    NORTHFRAME_DRAFTS_ROOT: path.join(root, 'content', 'drafts'),
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'content', 'private'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PASSWORD),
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

function adminHeaders(auth: { cookie: string; csrfToken: string }, json = false) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    ...(json ? { 'content-type': 'application/json' } : {}),
  }
}

async function setup(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-backup-'))
  const publicRoot = path.join(root, 'content', 'public')
  await mkdir(path.join(publicRoot, 'posts'), { recursive: true })
  await mkdir(path.join(root, 'content', 'drafts'), { recursive: true })
  await mkdir(path.join(root, 'storage', 'media', 'ab', 'cd'), { recursive: true })
  await writeFile(path.join(publicRoot, 'posts', 'backup-target.md'), [
    '---',
    'title: 备份目标文章',
    'slug: backup-target',
    'summary: 用于备份恢复测试的公开文章摘要。',
    'publishedAt: 2026-01-01T00:00:00+08:00',
    'category: 测试',
    '---',
    '',
    '版本一正文。',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'storage', 'media', 'ab', 'cd', 'photo.webp'), Buffer.from('media-one'))
  const env = await buildEnv(root)
  const app = await buildApp(env)
  t.after(async () => {
    await app.close().catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, env, publicRoot, storageRoot: path.join(root, 'storage') }
}

async function submitAndApprove(app: FastifyInstance, auth: { cookie: string; csrfToken: string }) {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'guestbook',
      author: 'Backup Tester',
      body: '备份前的评论',
      startedAt: Date.now() - 5_000,
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const id = created.json().id as number
  const approved = await app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/comments/${id}`,
    headers: adminHeaders(auth, true),
    payload: { status: 'approved' },
  })
  assert.equal(approved.statusCode, 200, approved.body)
  return id
}

test('backup, verify, download, restore and pending database swap', async (t) => {
  const { app, root, env, publicRoot, storageRoot } = await setup(t)
  const auth = await login(app)
  const commentId = await submitAndApprove(app, auth)

  const unauthenticated = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/backups',
    headers: originHeaders(ADMIN_ORIGIN),
  })
  assert.equal(unauthenticated.statusCode, 401)
  const publicHost = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/backups',
    headers: { host: 'localhost:3000', cookie: auth.cookie },
  })
  assert.equal(publicHost.statusCode, 404)
  const noCsrf = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/backups',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(noCsrf.statusCode, 403)

  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/backups',
    headers: adminHeaders(auth),
  })
  assert.equal(created.statusCode, 201, created.body)
  const manifest = created.json()
  assert.match(manifest.sha256, /^[a-f0-9]{64}$/)
  assert.ok(manifest.bytes > 0)
  assert.ok(manifest.contentFiles >= 1)
  assert.ok(manifest.mediaFiles >= 1)
  assert.ok(manifest.databaseBytes > 0)

  const listed = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/backups',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(listed.json().backups.length, 1)

  const downloaded = await app.inject({
    method: 'GET',
    url: `/api/v1/admin/backups/${manifest.id}/download`,
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(downloaded.statusCode, 200)
  assert.equal(downloaded.headers['content-type'], 'application/gzip')
  assert.match(String(downloaded.headers['content-disposition']), /attachment/)
  assert.ok(downloaded.rawPayload.length > 0)

  const verified = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${manifest.id}/verify`,
    headers: adminHeaders(auth),
  })
  assert.equal(verified.statusCode, 200, verified.body)
  assert.equal(verified.json().ok, true)

  // Diverge content, media and database after the backup.
  const targetPost = path.join(publicRoot, 'posts', 'backup-target.md')
  await writeFile(targetPost, (await readFile(targetPost, 'utf8')).replace('版本一正文。', '已修改正文。'))
  await unlink(path.join(storageRoot, 'media', 'ab', 'cd', 'photo.webp'))
  const deleted = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/comments/bulk',
    headers: adminHeaders(auth, true),
    payload: { ids: [commentId], action: 'delete' },
  })
  assert.equal(deleted.statusCode, 200, deleted.body)

  const restore = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${manifest.id}/restore`,
    headers: adminHeaders(auth, true),
    payload: { confirm: 'WRONG' },
  })
  assert.equal(restore.statusCode, 400)

  const restored = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${manifest.id}/restore`,
    headers: adminHeaders(auth, true),
    payload: { confirm: 'RESTORE' },
  })
  assert.equal(restored.statusCode, 200, restored.body)
  assert.equal(restored.json().restored, true)
  assert.equal(restored.json().restartRequired, true)
  assert.equal(restored.json().contentRestored, true)
  assert.equal(restored.json().mediaRestored, true)
  assert.notEqual(restored.json().safetyBackup.id, manifest.id)
  assert.match(await readFile(targetPost, 'utf8'), /版本一正文/)
  assert.equal(await readFile(path.join(storageRoot, 'media', 'ab', 'cd', 'photo.webp'), 'utf8'), 'media-one')
  assert.ok(await stat(path.join(storageRoot, 'northframe.db.restore-pending')))

  await app.close()
  const recovered = await buildApp(env)
  const recoveredAuth = await login(recovered)
  const comments = await recovered.inject({
    method: 'GET',
    url: '/api/v1/admin/comments?status=all',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: recoveredAuth.cookie },
  })
  assert.equal(comments.statusCode, 200, comments.body)
  assert.equal(comments.json().counts.approved, 1)
  assert.equal(comments.json().comments[0].id, commentId)
  await assert.rejects(() => stat(path.join(storageRoot, 'northframe.db.restore-pending')))

  // Tampered archives must fail verification and refuse restore.
  const safetyId = restored.json().safetyBackup.id as string
  const safetyFile = path.join(storageRoot, 'backups', `${safetyId}.tar.gz`)
  await appendFile(safetyFile, 'tamper')
  const badVerify = await recovered.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${safetyId}/verify`,
    headers: adminHeaders(recoveredAuth),
  })
  assert.equal(badVerify.json().ok, false)
  const badRestore = await recovered.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${safetyId}/restore`,
    headers: adminHeaders(recoveredAuth, true),
    payload: { confirm: 'RESTORE' },
  })
  assert.equal(badRestore.statusCode, 409)
  await recovered.close()
})
