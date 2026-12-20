import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { mkdir, mkdtemp, readFile, rm, stat, unlink, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { createBackup, listBackups, pruneBackups, restoreBackup, type BackupOptions } from '../src/backup'
import { BackupScheduler } from '../src/backup-schedule'
import { openDatabase } from '../src/database'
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

function buildTarEntry(name: string, data: Buffer, badChecksum = false) {
  const header = Buffer.alloc(512, 0)
  header.write(name, 0, 100, 'utf8')
  header.write('0000644\0', 100, 8, 'ascii')
  header.write('0000000\0', 108, 8, 'ascii')
  header.write('0000000\0', 116, 8, 'ascii')
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii')
  header.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii')
  header.fill(0x20, 148, 156)
  header.write('0', 156, 1, 'ascii')
  header.write('ustar\0', 257, 6, 'ascii')
  header.write('00', 263, 2, 'ascii')
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii')
  if (badChecksum) header.write('000000\0 ', 148, 8, 'ascii')
  const padding = (512 - (data.length % 512)) % 512
  return Buffer.concat([header, data, Buffer.alloc(padding, 0)])
}

function buildMaliciousArchive(entries: Array<{ name: string; data: string; badChecksum?: boolean }>) {
  return gzipSync(Buffer.concat([
    ...entries.map((entry) => buildTarEntry(entry.name, Buffer.from(entry.data), entry.badChecksum)),
    Buffer.alloc(1024, 0),
  ]))
}

async function writeBackupFixture(backupsDir: string, id: string, archive: Buffer) {
  await mkdir(backupsDir, { recursive: true })
  await writeFile(path.join(backupsDir, `${id}.tar.gz`), archive)
  const sha256 = createHash('sha256').update(archive).digest('hex')
  await writeFile(path.join(backupsDir, `${id}.json`), JSON.stringify({
    id,
    file: `${id}.tar.gz`,
    createdAt: new Date().toISOString(),
    bytes: archive.length,
    sha256,
    files: 1,
    contentFiles: 1,
    mediaFiles: 0,
    databaseBytes: 0,
  }))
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
  assert.equal(manifest.trigger, 'manual')

  const listed = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/backups',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(listed.json().backups.length, 1)
  assert.deepEqual(listed.json().schedule, {
    enabled: false,
    intervalHours: 0,
    retention: 7,
    lastBackupAt: manifest.createdAt,
    nextRunAt: null,
  })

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
  assert.equal(restored.json().safetyBackup.trigger, 'safety')
  assert.match(await readFile(targetPost, 'utf8'), /版本一正文/)
  assert.equal(await readFile(path.join(storageRoot, 'media', 'ab', 'cd', 'photo.webp'), 'utf8'), 'media-one')
  assert.ok(await stat(path.join(storageRoot, 'northframe.db.restore-pending')))
  if (process.platform !== 'win32') {
    assert.equal((await stat(path.join(storageRoot, 'backups', `${manifest.id}.tar.gz`))).mode & 0o777, 0o600)
    assert.equal((await stat(path.join(storageRoot, 'backups', `${manifest.id}.json`))).mode & 0o777, 0o600)
    assert.equal((await stat(path.join(storageRoot, 'northframe.db.restore-pending'))).mode & 0o777, 0o600)
  }

  // Until the restart applies the pending DB, mutations must be refused.
  const writeAfterRestore = await app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'guestbook',
      author: 'Blocked',
      body: 'must not be lost on restart',
      startedAt: Date.now() - 5_000,
    },
  })
  assert.equal(writeAfterRestore.statusCode, 503)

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

test('malicious archives with bad tar checksums or traversal are rejected atomically', async (t) => {
  const { app, root, storageRoot, publicRoot } = await setup(t)
  const auth = await login(app)
  const targetPost = path.join(publicRoot, 'posts', 'backup-target.md')
  const before = await readFile(targetPost, 'utf8')
  const backupsDir = path.join(storageRoot, 'backups')

  const badChecksumId = 'malicious-checksum'
  await writeBackupFixture(backupsDir, badChecksumId, buildMaliciousArchive([
    { name: 'content/public/posts/backup-target.md', data: 'EVIL', badChecksum: true },
  ]))
  const badChecksum = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${badChecksumId}/restore`,
    headers: adminHeaders(auth, true),
    payload: { confirm: 'RESTORE' },
  })
  assert.equal(badChecksum.statusCode, 400, badChecksum.body)
  assert.equal(await readFile(targetPost, 'utf8'), before)
  await assert.rejects(() => stat(path.join(storageRoot, 'northframe.db.restore-pending')))

  const traversalId = 'malicious-traversal'
  await writeBackupFixture(backupsDir, traversalId, buildMaliciousArchive([
    { name: '../escape.txt', data: 'EVIL' },
  ]))
  const traversal = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/backups/${traversalId}/restore`,
    headers: adminHeaders(auth, true),
    payload: { confirm: 'RESTORE' },
  })
  assert.equal(traversal.statusCode, 400, traversal.body)
  await assert.rejects(() => stat(path.join(root, 'escape.txt')))
  assert.equal(await readFile(targetPost, 'utf8'), before)
})

async function retentionFixture(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-retention-'))
  const storageRoot = path.join(root, 'storage')
  const contentRoot = path.join(root, 'content')
  await mkdir(path.join(contentRoot, 'public', 'posts'), { recursive: true })
  await mkdir(storageRoot, { recursive: true })
  await writeFile(path.join(contentRoot, 'public', 'posts', 'retention-target.md'), 'retention-content')
  const database = openDatabase(storageRoot)
  t.after(async () => {
    try { database.close() } catch { /* already closed */ }
    await rm(root, { recursive: true, force: true })
  })
  let now = Date.parse('2026-12-20T00:00:00Z')
  const options: BackupOptions = {
    contentRoot,
    storageRoot,
    mediaRoot: path.join(storageRoot, 'media'),
    privateMediaRoot: path.join(storageRoot, 'private-media'),
    backupsDir: path.join(storageRoot, 'backups'),
    database: { backupTo: (file: string) => database.backupTo(file) },
    now: () => now,
  }
  return {
    options,
    advance(ms: number) { now += ms },
  }
}

test('retention prunes oldest archives and sidecars while keeping the newest N', async (t) => {
  const { options, advance } = await retentionFixture(t)
  const created = []
  for (let index = 0; index < 4; index += 1) {
    created.push(await createBackup(options))
    advance(60_000)
  }
  assert.equal(created[0]?.trigger, 'manual')
  const removed = await pruneBackups(options.backupsDir, 2)
  assert.deepEqual([...removed].sort(), [created[0]!.id, created[1]!.id].sort())
  const left = await listBackups(options.backupsDir)
  assert.deepEqual(left.map((item) => item.id), [created[3]!.id, created[2]!.id])
  for (const id of removed) {
    await assert.rejects(() => stat(path.join(options.backupsDir, `${id}.tar.gz`)))
    await assert.rejects(() => stat(path.join(options.backupsDir, `${id}.json`)))
  }
  await assert.rejects(() => pruneBackups(options.backupsDir, 0))
  await assert.rejects(() => pruneBackups(options.backupsDir, 1.5))
})

test('scheduled backups run when due, respect canRun and apply retention', async (t) => {
  const { options, advance } = await retentionFixture(t)
  let allowed = true
  const events: Array<{ id: string; pruned: string[] }> = []
  const scheduledDelays: number[] = []
  const scheduler = new BackupScheduler({
    options,
    intervalHours: 24,
    retention: 2,
    now: () => options.now!(),
    canRun: () => allowed,
    onCreated: (manifest, pruned) => events.push({ id: manifest.id, pruned }),
    setTimer: (_callback, delayMs) => {
      scheduledDelays.push(delayMs)
      return { unref() { /* no-op for fake timer */ } } as unknown as ReturnType<typeof setTimeout>
    },
    clearTimer: () => undefined,
  })

  const first = await scheduler.runCheck()
  assert.ok(first)
  assert.equal(first.trigger, 'scheduled')
  assert.equal(events.length, 1)
  assert.deepEqual(events[0]?.pruned, [])

  // Not due yet: no new archive and a short check is scheduled.
  assert.equal(await scheduler.runCheck(), null)
  advance(23 * 60 * 60 * 1000)
  assert.equal(await scheduler.runCheck(), null)
  assert.equal((await listBackups(options.backupsDir)).length, 1)

  advance(2 * 60 * 60 * 1000)
  const second = await scheduler.runCheck()
  assert.ok(second)
  assert.equal((await listBackups(options.backupsDir)).length, 2)

  // Restore/restart/publish guard skips due runs without creating an archive.
  allowed = false
  advance(25 * 60 * 60 * 1000)
  assert.equal(await scheduler.runCheck(), null)
  assert.equal((await listBackups(options.backupsDir)).length, 2)

  allowed = true
  const third = await scheduler.runCheck()
  assert.ok(third)
  assert.equal(events.length, 3)
  assert.deepEqual(events[2]?.pruned, [first.id])
  const left = await listBackups(options.backupsDir)
  assert.deepEqual(left.map((item) => item.id).sort(), [second.id, third.id].sort())
  assert.ok(scheduledDelays.every((delay) => delay >= 0 && delay <= 24 * 60 * 60 * 1000))
  await scheduler.stop()
})

test('a failure during restore commit rolls back already-swapped targets', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-restore-rollback-'))
  const storageRoot = path.join(root, 'storage')
  const contentRoot = path.join(root, 'content')
  const mediaRoot = path.join(storageRoot, 'media')
  const privateMediaRoot = path.join(storageRoot, 'private-media')
  const backupsDir = path.join(storageRoot, 'backups')
  await mkdir(path.join(contentRoot, 'public', 'posts'), { recursive: true })
  await mkdir(path.join(mediaRoot, 'ab'), { recursive: true })
  const contentFile = path.join(contentRoot, 'public', 'posts', 'rollback-target.md')
  const mediaFile = path.join(mediaRoot, 'ab', 'photo.webp')
  await writeFile(contentFile, 'backup-content')
  await writeFile(mediaFile, 'backup-media')
  const database = openDatabase(storageRoot)
  t.after(async () => {
    try { database.close() } catch { /* already closed */ }
    await rm(root, { recursive: true, force: true })
  })
  const options: BackupOptions = {
    contentRoot,
    storageRoot,
    mediaRoot,
    privateMediaRoot,
    backupsDir,
    database: { backupTo: (file: string) => database.backupTo(file) },
  }
  const manifest = await createBackup(options)
  await writeFile(contentFile, 'pre-restore-content')
  await writeFile(mediaFile, 'pre-restore-media')
  options.restoreHooks = {
    beforeSwap(_target: string, index: number) {
      if (index === 1) throw new Error('injected swap failure')
    },
  }
  await assert.rejects(() => restoreBackup(options, manifest.id), /恢复失败并已回滚/)
  // index 0 (content) had already swapped before the injected failure; it must
  // be restored to the pre-restore state together with untouched media.
  assert.equal(await readFile(contentFile, 'utf8'), 'pre-restore-content')
  assert.equal(await readFile(mediaFile, 'utf8'), 'pre-restore-media')
  await assert.rejects(() => stat(path.join(storageRoot, 'northframe.db.restore-pending')))
  if (process.platform !== 'win32') {
    for (const file of [
      path.join(storageRoot, 'northframe.db'),
      path.join(storageRoot, 'northframe.db-wal'),
      path.join(storageRoot, 'northframe.db-shm'),
    ]) {
      const info = await stat(file).catch(() => null)
      if (info) assert.equal(info.mode & 0o777, 0o600, file)
    }
  }
})
