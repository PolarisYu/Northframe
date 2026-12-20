import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod, copyFile, cp, lstat, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

export class BackupError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'BackupError'
  }
}

export type BackupTrigger = 'manual' | 'scheduled' | 'safety'

export interface BackupManifest {
  id: string
  file: string
  createdAt: string
  bytes: number
  sha256: string
  files: number
  contentFiles: number
  mediaFiles: number
  databaseBytes: number
  /** Optional for manifests written before scheduled backups existed. */
  trigger?: BackupTrigger
}

export interface BackupOptions {
  contentRoot: string
  storageRoot: string
  mediaRoot: string
  privateMediaRoot: string
  backupsDir: string
  database: { backupTo: (file: string) => void }
  now?: () => number
  trigger?: BackupTrigger
  /** Test hook used to inject a failure between restore target swaps. */
  restoreHooks?: { beforeSwap?: (target: string, index: number) => void | Promise<void> }
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
const MAX_RESTORE_FILES = 20_000
const MAX_RESTORE_BYTES = 1024 * 1024 * 1024
const MAX_DATABASE_BACKUP_BYTES = 256 * 1024 * 1024
// Tar headers/padding plus a generous safety margin for up to 20k files.
const MAX_DECOMPRESSED_BYTES = MAX_RESTORE_BYTES + 64 * 1024 * 1024
const MAX_TRAILING_ZERO_BYTES = 1024 * 1024

function validateId(id: string) {
  if (!ID_PATTERN.test(id)) throw new BackupError('无效的备份 ID。')
  return id
}

async function exists(target: string) {
  return lstat(target).then(() => true, () => false)
}

async function chmodBestEffort(target: string, mode: number) {
  await chmod(target, mode).catch(() => undefined)
}

async function hashFile(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

interface ArchiveEntry {
  archivePath: string
  filePath: string
  size: number
  mtimeMs: number
}

function byteLength(value: string) {
  return Buffer.byteLength(value, 'utf8')
}

function splitUstarPath(archivePath: string) {
  const clean = archivePath.replace(/\\/g, '/')
  if (byteLength(clean) <= 100) return { name: clean, prefix: '' }
  for (let index = clean.length - 1; index > 0; index -= 1) {
    if (clean[index] !== '/') continue
    const prefix = clean.slice(0, index)
    const name = clean.slice(index + 1)
    if (byteLength(prefix) <= 155 && byteLength(name) <= 100 && name.length > 0) {
      return { prefix, name }
    }
  }
  throw new BackupError(`备份路径过长，无法写入归档：${archivePath}`)
}

function writeField(buffer: Buffer, offset: number, length: number, value: string) {
  const data = Buffer.from(value, 'utf8')
  data.copy(buffer, offset, 0, Math.min(data.length, length))
}

function tarHeader(entry: ArchiveEntry) {
  const { name, prefix } = splitUstarPath(entry.archivePath)
  const header = Buffer.alloc(512, 0)
  writeField(header, 0, 100, name)
  // The SQLite snapshot and metadata sidecar inside the archive are private.
  const secret = entry.archivePath === 'storage/northframe.db'
    || entry.archivePath === 'storage/media-library.json'
  writeField(header, 100, 8, secret ? '0000600\0' : '0000644\0')
  writeField(header, 108, 8, '0000000\0')
  writeField(header, 116, 8, '0000000\0')
  writeField(header, 124, 12, `${entry.size.toString(8).padStart(11, '0')}\0`)
  const mtime = Math.max(0, Math.floor(entry.mtimeMs / 1000)).toString(8).padStart(11, '0')
  writeField(header, 136, 12, `${mtime}\0`)
  header.fill(0x20, 148, 156)
  header.write('0', 156, 1, 'ascii')
  writeField(header, 257, 6, 'ustar\0')
  writeField(header, 263, 2, '00')
  writeField(header, 345, 155, prefix)
  let checksum = 0
  for (const byte of header) checksum += byte
  writeField(header, 148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `)
  return header
}

async function collectDirectory(
  root: string,
  archivePrefix: string,
  output: ArchiveEntry[],
  depth = 0,
): Promise<number> {
  if (depth > 20) throw new BackupError('目录层级过深，无法备份。')
  let count = 0
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(root, entry.name)
    if (entry.isDirectory()) {
      count += await collectDirectory(full, `${archivePrefix}/${entry.name}`, output, depth + 1)
      continue
    }
    if (!entry.isFile()) continue
    const info = await lstat(full)
    if (!info.isFile() || info.isSymbolicLink()) continue
    output.push({
      archivePath: `${archivePrefix}/${entry.name}`,
      filePath: full,
      size: info.size,
      mtimeMs: info.mtimeMs,
    })
    count += 1
  }
  return count
}

export async function listBackups(backupsDir: string): Promise<BackupManifest[]> {
  const entries = await readdir(backupsDir, { withFileTypes: true }).catch(() => [])
  const manifests: BackupManifest[] = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.tar.gz')) continue
    const id = entry.name.slice(0, -'.tar.gz'.length)
    if (!ID_PATTERN.test(id)) continue
    const sidecar = path.join(backupsDir, `${id}.json`)
    try {
      const manifest = JSON.parse(await readFile(sidecar, 'utf8')) as BackupManifest
      if (manifest.id === id) manifests.push(manifest)
    } catch {
      const info = await stat(path.join(backupsDir, entry.name))
      manifests.push({
        id,
        file: entry.name,
        createdAt: info.mtime.toISOString(),
        bytes: info.size,
        sha256: '',
        files: 0,
        contentFiles: 0,
        mediaFiles: 0,
        databaseBytes: 0,
      })
    }
  }
  return manifests.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

export async function createBackup(options: BackupOptions): Promise<BackupManifest> {
  const now = options.now?.() ?? Date.now()
  const stamp = new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const id = `northframe-${stamp}-${randomBytes(3).toString('hex')}`
  const filename = `${id}.tar.gz`
  const archive = path.join(options.backupsDir, filename)
  await mkdir(options.backupsDir, { recursive: true, mode: 0o700 })
  await chmodBestEffort(options.backupsDir, 0o700)

  const entries: ArchiveEntry[] = []
  const contentFiles = await exists(options.contentRoot)
    ? await collectDirectory(options.contentRoot, 'content', entries)
    : 0
  const mediaBefore = entries.length
  if (await exists(options.mediaRoot)) {
    await collectDirectory(options.mediaRoot, 'storage/media', entries)
  }
  if (await exists(options.privateMediaRoot)) {
    await collectDirectory(options.privateMediaRoot, 'storage/private-media', entries)
  }
  const mediaFiles = entries.length - mediaBefore
  const metadataPath = path.join(options.storageRoot, 'media-library.json')
  if (await exists(metadataPath)) {
    const info = await lstat(metadataPath)
    entries.push({
      archivePath: 'storage/media-library.json',
      filePath: metadataPath,
      size: info.size,
      mtimeMs: info.mtimeMs,
    })
  }

  const snapshotDir = path.join(options.backupsDir, `.snapshot-${randomUUID()}`)
  await mkdir(snapshotDir, { recursive: true, mode: 0o700 })
  const snapshot = path.join(snapshotDir, 'northframe.db')
  let databaseBytes = 0
  try {
    options.database.backupTo(snapshot)
    await chmodBestEffort(snapshot, 0o600)
    const info = await lstat(snapshot)
    if (info.size > MAX_DATABASE_BACKUP_BYTES) throw new BackupError('数据库快照超过 256 MiB 限制', 500)
    databaseBytes = info.size
    entries.push({
      archivePath: 'storage/northframe.db',
      filePath: snapshot,
      size: info.size,
      mtimeMs: info.mtimeMs,
    })

    const temporary = `${archive}.${randomUUID()}.tmp`
    const source = Readable.from((async function* () {
      for (const entry of entries) {
        yield tarHeader(entry)
        let remaining = entry.size
        for await (const chunk of createReadStream(entry.filePath)) {
          if (remaining <= 0) break
          if (chunk.length > remaining) {
            yield chunk.subarray(0, remaining)
            remaining = 0
            break
          }
          yield chunk
          remaining -= chunk.length
        }
        // A file that shrank between stat and streaming must not corrupt the tar framing.
        if (remaining > 0) throw new BackupError('备份源文件在读取期间发生变化。', 409)
        const padding = (512 - (entry.size % 512)) % 512
        if (padding > 0) yield Buffer.alloc(padding, 0)
      }
      yield Buffer.alloc(1024, 0)
    })())
    try {
      await pipeline(source, createGzip({ level: 1 }), createWriteStream(temporary, { mode: 0o600 }))
      await chmodBestEffort(temporary, 0o600)
      await rename(temporary, archive)
    } finally {
      await rm(temporary, { force: true })
    }
    await chmodBestEffort(archive, 0o600)
    const archiveInfo = await lstat(archive)
    const manifest: BackupManifest = {
      id,
      file: filename,
      createdAt: new Date(now).toISOString(),
      bytes: archiveInfo.size,
      sha256: await hashFile(archive),
      files: entries.length,
      contentFiles,
      mediaFiles,
      databaseBytes,
      trigger: options.trigger ?? 'manual',
    }
    const sidecar = path.join(options.backupsDir, `${id}.json`)
    await writeFile(`${sidecar}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
    await chmodBestEffort(`${sidecar}.tmp`, 0o600)
    await rename(`${sidecar}.tmp`, sidecar)
    await chmodBestEffort(sidecar, 0o600)
    return manifest
  } finally {
    await rm(snapshotDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function verifyBackup(backupsDir: string, id: string) {
  validateId(id)
  const archive = path.join(backupsDir, `${id}.tar.gz`)
  if (!(await exists(archive))) throw new BackupError('备份不存在。', 404)
  let manifest: BackupManifest
  try {
    manifest = JSON.parse(await readFile(path.join(backupsDir, `${id}.json`), 'utf8')) as BackupManifest
  } catch {
    throw new BackupError('备份缺少校验清单。', 404)
  }
  if (
    !manifest || manifest.id !== id || manifest.file !== `${id}.tar.gz`
    || typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)
  ) {
    throw new BackupError('备份校验清单无效。', 409)
  }
  const actual = await hashFile(archive)
  return { ok: actual === manifest.sha256, expected: manifest.sha256, actual }
}

export async function deleteBackup(backupsDir: string, id: string) {
  validateId(id)
  const archive = path.join(backupsDir, `${id}.tar.gz`)
  if (!(await exists(archive))) throw new BackupError('备份不存在。', 404)
  await rm(archive, { force: true })
  await rm(path.join(backupsDir, `${id}.json`), { force: true })
}

/**
 * Retention for automatic backups: keep the newest `keep` archives (any
 * trigger) and delete older archives with their sidecar manifests. Never
 * deletes the newest archive, so at least one restore point always remains.
 */
export async function pruneBackups(backupsDir: string, keep: number): Promise<string[]> {
  if (!Number.isInteger(keep) || keep < 1 || keep > 1_000) {
    throw new BackupError('无效的备份保留数量。')
  }
  const backups = await listBackups(backupsDir)
  const stale = backups.slice(keep)
  const removed: string[] = []
  for (const backup of stale) {
    await deleteBackup(backupsDir, backup.id)
    removed.push(backup.id)
  }
  return removed
}

function parseTarOctal(field: Buffer, label: string) {
  const text = field.toString('ascii').replace(/\0.*$/, '').trim()
  if (!/^[0-7]+$/.test(text)) throw new BackupError(`备份 tar ${label}字段无效。`)
  const value = Number.parseInt(text, 8)
  if (!Number.isSafeInteger(value) || value < 0) throw new BackupError(`备份 tar ${label}超出范围。`)
  return value
}

function verifyTarHeader(header: Buffer) {
  const expected = parseTarOctal(header.subarray(148, 156), '校验和')
  const copy = Buffer.from(header)
  copy.fill(0x20, 148, 156)
  let sum = 0
  for (const byte of copy) sum += byte
  if (sum !== expected) throw new BackupError('备份 tar 头校验和无效。')
}

async function extractArchive(archive: string, targetRoot: string, expectedSha256: string) {
  const hash = createHash('sha256')
  const raw = createReadStream(archive)
  const gunzip = createGunzip()
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk)
      callback(null, chunk)
    },
  })
  raw.on('error', (error) => hashing.destroy(error))
  hashing.on('error', (error) => gunzip.destroy(error))
  raw.pipe(hashing).pipe(gunzip)
  const iterator = gunzip[Symbol.asyncIterator]()
  let pending: Buffer = Buffer.alloc(0)
  let totalRead = 0

  async function appendPending(bytes: number) {
    while (pending.length < bytes) {
      const next = await iterator.next()
      if (next.done) throw new BackupError('备份归档不完整。')
      const chunk = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value as Uint8Array)
      totalRead += chunk.length
      if (totalRead > MAX_DECOMPRESSED_BYTES) throw new BackupError('备份解压体积超过限制。')
      pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk])
    }
  }
  async function take(bytes: number) {
    await appendPending(bytes)
    const out = pending.subarray(0, bytes)
    pending = pending.subarray(bytes)
    return out
  }

  let files = 0
  let totalBytes = 0
  const seen = new Set<string>()
  try {
    while (true) {
      const header = await take(512)
      if (header.every((byte) => byte === 0)) {
        let trailing = pending.length
        if (!pending.every((byte) => byte === 0)) throw new BackupError('备份归档尾部包含数据。')
        while (true) {
          const next = await iterator.next()
          if (next.done) break
          const chunk = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value as Uint8Array)
          trailing += chunk.length
          totalRead += chunk.length
          if (trailing > MAX_TRAILING_ZERO_BYTES || totalRead > MAX_DECOMPRESSED_BYTES) {
            throw new BackupError('备份归档尾部包含多余数据。')
          }
          if (!chunk.every((byte) => byte === 0)) throw new BackupError('备份归档尾部包含数据。')
        }
        break
      }
      verifyTarHeader(header)
      const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
      const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
      const name = rawPrefix ? `${rawPrefix}/${rawName}` : rawName
      const type = header.subarray(156, 157).toString('ascii')
      if (type !== '0' && type !== '\0') throw new BackupError('备份包含不支持的条目类型。')
      if (!name || name.startsWith('/') || name.includes('\\') || name.includes('\u0000')) {
        throw new BackupError('备份包含不安全的路径。')
      }
      const segments = name.split('/')
      if (segments.some((part) => part === '' || part === '..' || part === '.')) {
        throw new BackupError('备份包含不安全的路径。')
      }
      const allowed = name === 'content' || name.startsWith('content/')
        || name.startsWith('storage/media/')
        || name.startsWith('storage/private-media/')
        || name === 'storage/media-library.json'
        || name === 'storage/northframe.db'
      if (!allowed) throw new BackupError(`备份包含未允许的路径：${name}`)
      if (seen.has(name)) throw new BackupError(`备份包含重复条目：${name}`)
      seen.add(name)
      const size = parseTarOctal(header.subarray(124, 136), '大小')
      if (name === 'storage/northframe.db' && size > MAX_DATABASE_BACKUP_BYTES) {
        throw new BackupError('数据库快照超过 256 MiB 限制。')
      }
      files += 1
      totalBytes += size
      if (files > MAX_RESTORE_FILES || totalBytes > MAX_RESTORE_BYTES) {
        throw new BackupError('备份超过恢复大小限制。')
      }
      const root = path.resolve(targetRoot)
      const destination = path.resolve(root, ...segments)
      if (!destination.startsWith(root + path.sep)) throw new BackupError('备份路径越界。')
      try {
        await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
      } catch {
        throw new BackupError(`备份路径冲突：${name}`)
      }
      let handle
      try {
        handle = await open(destination, 'wx', 0o600)
      } catch {
        throw new BackupError(`备份路径冲突：${name}`)
      }
      try {
        let remaining = size
        while (remaining > 0) {
          const chunk = await take(Math.min(64 * 1024, remaining))
          let offset = 0
          while (offset < chunk.length) {
            const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset)
            if (bytesWritten <= 0) throw new BackupError('无法写入恢复文件。', 500)
            offset += bytesWritten
          }
          remaining -= chunk.length
        }
      } finally {
        await handle.close()
      }
      await chmodBestEffort(destination, 0o600)
      const padding = (512 - (size % 512)) % 512
      if (padding > 0) await take(padding)
    }
    const actual = hash.digest('hex')
    if (actual !== expectedSha256) throw new BackupError('备份校验失败，未执行恢复。', 409)
    return { files, bytes: totalBytes }
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError('备份归档损坏或无法解压。', 400)
  } finally {
    raw.destroy()
    hashing.destroy()
    gunzip.destroy()
  }
}

interface RestoreOperation {
  target: string
  staged: string
  hadTarget: boolean
  old: string | null
  applied: boolean
}

async function stageDirectory(source: string, target: string, token: string): Promise<string | null> {
  if (!(await exists(source))) return null
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const staged = path.join(path.dirname(target), `.${path.basename(target)}.restore-${token}-${randomUUID().slice(0, 8)}`)
  await cp(source, staged, { recursive: true, errorOnExist: true, force: false })
  return staged
}

async function stageFile(source: string, target: string, token: string): Promise<string | null> {
  if (!(await exists(source))) return null
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const staged = path.join(path.dirname(target), `.${path.basename(target)}.restore-${token}-${randomUUID().slice(0, 8)}`)
  await copyFile(source, staged)
  await chmodBestEffort(staged, 0o600)
  const handle = await open(staged, 'r+')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
  return staged
}

export async function restoreBackup(options: BackupOptions, id: string) {
  validateId(id)
  const verification = await verifyBackup(options.backupsDir, id)
  if (!verification.ok) throw new BackupError('备份校验失败，未执行恢复。', 409)
  const safety = await createBackup({ ...options, trigger: 'safety' })
  const archive = path.join(options.backupsDir, `${id}.tar.gz`)
  const work = path.join(options.storageRoot, 'restores', `${id}-${randomUUID().replaceAll('-', '').slice(0, 8)}`)
  const token = randomUUID().replaceAll('-', '').slice(0, 8)
  await mkdir(work, { recursive: true, mode: 0o700 })
  await chmodBestEffort(work, 0o700)
  const operations: RestoreOperation[] = []
  try {
    const extracted = await extractArchive(archive, work, verification.expected)

    const contentStage = await stageDirectory(path.join(work, 'content'), options.contentRoot, token)
    if (contentStage) operations.push({ target: options.contentRoot, staged: contentStage, hadTarget: false, old: null, applied: false })
    const mediaStage = await stageDirectory(path.join(work, 'storage', 'media'), options.mediaRoot, token)
    if (mediaStage) operations.push({ target: options.mediaRoot, staged: mediaStage, hadTarget: false, old: null, applied: false })
    const privateStage = await stageDirectory(path.join(work, 'storage', 'private-media'), options.privateMediaRoot, token)
    if (privateStage) operations.push({ target: options.privateMediaRoot, staged: privateStage, hadTarget: false, old: null, applied: false })
    const metadataStage = await stageFile(
      path.join(work, 'storage', 'media-library.json'),
      path.join(options.storageRoot, 'media-library.json'),
      token,
    )
    if (metadataStage) {
      operations.push({
        target: path.join(options.storageRoot, 'media-library.json'),
        staged: metadataStage,
        hadTarget: false,
        old: null,
        applied: false,
      })
    }
    const databaseFile = path.join(work, 'storage', 'northframe.db')
    let restartRequired = false
    if (await exists(databaseFile)) {
      const pending = path.join(options.storageRoot, 'northframe.db.restore-pending')
      const pendingStage = await stageFile(databaseFile, pending, token)
      if (pendingStage) {
        operations.push({ target: pending, staged: pendingStage, hadTarget: false, old: null, applied: false })
        restartRequired = true
      }
    }

    try {
      let index = 0
      for (const operation of operations) {
        await options.restoreHooks?.beforeSwap?.(operation.target, index)
        index += 1
        operation.hadTarget = await exists(operation.target)
        if (operation.hadTarget) {
          const old = `${operation.target}.pre-restore-${token}-${randomUUID().slice(0, 8)}`
          await rename(operation.target, old)
          operation.old = old
        }
        await rename(operation.staged, operation.target)
        operation.applied = true
      }
    } catch (error) {
      // Roll back every already-swapped target before reporting the failure.
      for (const operation of [...operations].reverse()) {
        if (operation.applied) {
          await rm(operation.target, { recursive: true, force: true }).catch(() => undefined)
          operation.applied = false
        }
        if (operation.old) {
          await rename(operation.old, operation.target).catch(() => undefined)
          operation.old = null
        }
      }
      throw new BackupError(error instanceof Error ? `恢复失败并已回滚：${error.message}` : '恢复失败并已回滚。', 500)
    }
    for (const operation of operations) {
      if (operation.old) await rm(operation.old, { recursive: true, force: true }).catch(() => undefined)
    }
    return {
      restored: true,
      restartRequired,
      safetyBackup: safety,
      files: extracted.files,
      bytes: extracted.bytes,
      contentRestored: Boolean(contentStage),
      mediaRestored: Boolean(mediaStage),
      privateMediaRestored: Boolean(privateStage),
    }
  } finally {
    for (const operation of operations) {
      await rm(operation.staged, { recursive: true, force: true }).catch(() => undefined)
    }
    await rm(work, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Applied before the service opens SQLite on the next start after a restore. */
export async function applyPendingDatabaseRestore(storageRoot: string) {
  const pending = path.join(storageRoot, 'northframe.db.restore-pending')
  const database = path.join(storageRoot, 'northframe.db')
  const recovery = `${database}.pre-pending`
  // Recover if a previous start was interrupted between the two renames.
  if (await exists(recovery) && !(await exists(database))) {
    await rename(recovery, database)
  } else if (await exists(recovery)) {
    await rm(recovery, { force: true }).catch(() => undefined)
  }
  if (!(await exists(pending))) return false
  const info = await lstat(pending)
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new BackupError('待应用的数据库恢复文件不是普通文件。', 409)
  }
  await chmodBestEffort(pending, 0o600)
  let movedOld = false
  try {
    if (await exists(database)) {
      if (await exists(recovery)) await rm(recovery, { force: true })
      await rename(database, recovery)
      movedOld = true
    }
    await rename(pending, database)
  } catch (error) {
    if (movedOld && !(await exists(database)) && await exists(recovery)) {
      await rename(recovery, database).catch(() => undefined)
    }
    throw error
  }
  await rm(recovery, { force: true }).catch(() => undefined)
  for (const suffix of ['-wal', '-shm']) {
    await rm(`${database}${suffix}`, { force: true }).catch(() => undefined)
  }
  await chmodBestEffort(database, 0o600)
  return true
}
