import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

export class BackupError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'BackupError'
  }
}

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
}

export interface BackupOptions {
  contentRoot: string
  storageRoot: string
  mediaRoot: string
  privateMediaRoot: string
  backupsDir: string
  database: { backupTo: (file: string) => void }
  now?: () => number
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
const MAX_RESTORE_FILES = 20_000
const MAX_RESTORE_BYTES = 1024 * 1024 * 1024
const MAX_DATABASE_BACKUP_BYTES = 256 * 1024 * 1024

function validateId(id: string) {
  if (!ID_PATTERN.test(id)) throw new BackupError('无效的备份 ID。')
  return id
}

async function exists(target: string) {
  return stat(target).then(() => true, () => false)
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
  writeField(header, 100, 8, '0000644\0')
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
  limits: { content: boolean },
  depth = 0,
): Promise<number> {
  if (depth > 20) throw new BackupError('目录层级过深，无法备份。')
  let count = 0
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(root, entry.name)
    if (entry.isDirectory()) {
      count += await collectDirectory(full, `${archivePrefix}/${entry.name}`, output, limits, depth + 1)
      continue
    }
    if (!entry.isFile()) continue
    const info = await stat(full)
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

  const entries: ArchiveEntry[] = []
  const contentFiles = await exists(options.contentRoot)
    ? await collectDirectory(options.contentRoot, 'content', entries, { content: true })
    : 0
  const mediaBefore = entries.length
  if (await exists(options.mediaRoot)) {
    await collectDirectory(options.mediaRoot, 'storage/media', entries, { content: false })
  }
  if (await exists(options.privateMediaRoot)) {
    await collectDirectory(options.privateMediaRoot, 'storage/private-media', entries, { content: false })
  }
  const mediaFiles = entries.length - mediaBefore
  const metadataPath = path.join(options.storageRoot, 'media-library.json')
  if (await exists(metadataPath)) {
    const info = await stat(metadataPath)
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
    const info = await stat(snapshot)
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
        for await (const chunk of createReadStream(entry.filePath)) yield chunk
        const padding = (512 - (entry.size % 512)) % 512
        if (padding > 0) yield Buffer.alloc(padding, 0)
      }
      yield Buffer.alloc(1024, 0)
    })())
    try {
      await pipeline(source, createGzip({ level: 1 }), createWriteStream(temporary, { mode: 0o600 }))
      await rename(temporary, archive)
    } finally {
      await rm(temporary, { force: true })
    }
    const archiveInfo = await stat(archive)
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
    }
    const sidecar = path.join(options.backupsDir, `${id}.json`)
    await writeFile(`${sidecar}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
    await rename(`${sidecar}.tmp`, sidecar)
    return manifest
  } finally {
    await rm(snapshotDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function verifyBackup(backupsDir: string, id: string) {
  validateId(id)
  const archive = path.join(backupsDir, `${id}.tar.gz`)
  if (!(await exists(archive))) throw new BackupError('备份不存在。', 404)
  let expected = ''
  try {
    const manifest = JSON.parse(await readFile(path.join(backupsDir, `${id}.json`), 'utf8')) as BackupManifest
    expected = manifest.sha256
  } catch {
    throw new BackupError('备份缺少校验清单。', 404)
  }
  const actual = await hashFile(archive)
  return { ok: expected !== '' && actual === expected, expected, actual }
}

export async function deleteBackup(backupsDir: string, id: string) {
  validateId(id)
  const archive = path.join(backupsDir, `${id}.tar.gz`)
  if (!(await exists(archive))) throw new BackupError('备份不存在。', 404)
  await rm(archive, { force: true })
  await rm(path.join(backupsDir, `${id}.json`), { force: true })
}

function parseOctal(field: Buffer) {
  const text = field.toString('ascii').replace(/\0.*$/, '').trim()
  if (!/^[0-7]+$/.test(text)) return 0
  return Number.parseInt(text, 8)
}

async function extractArchive(archive: string, targetRoot: string) {
  const iterator = createReadStream(archive).pipe(createGunzip())[Symbol.asyncIterator]()
  let pending = Buffer.alloc(0)
  async function ensure(bytes: number) {
    while (pending.length < bytes) {
      const next = await iterator.next()
      if (next.done) throw new BackupError('备份归档不完整。')
      pending = Buffer.concat([pending, next.value as Buffer])
    }
  }
  async function take(bytes: number) {
    await ensure(bytes)
    const out = pending.subarray(0, bytes)
    pending = pending.subarray(bytes)
    return out
  }

  let files = 0
  let totalBytes = 0
  while (true) {
    const header = await take(512)
    if (header.every((byte) => byte === 0)) break
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
    const name = rawPrefix ? `${rawPrefix}/${rawName}` : rawName
    const type = header.subarray(156, 157).toString('ascii')
    const size = parseOctal(header.subarray(124, 136))
    if (type !== '0' && type !== '\0') throw new BackupError('备份包含不支持的条目类型。')
    if (!name || name.startsWith('/') || name.includes('\\') || name.split('/').some((part) => part === '..' || part === '.')) {
      throw new BackupError('备份包含不安全的路径。')
    }
    const allowed = name === 'content' || name.startsWith('content/')
      || name.startsWith('storage/media/')
      || name.startsWith('storage/private-media/')
      || name === 'storage/media-library.json'
      || name === 'storage/northframe.db'
    if (!allowed) throw new BackupError(`备份包含未允许的路径：${name}`)
    files += 1
    totalBytes += size
    if (files > MAX_RESTORE_FILES || totalBytes > MAX_RESTORE_BYTES) {
      throw new BackupError('备份超过恢复大小限制。')
    }
    const destination = path.resolve(targetRoot, ...name.split('/'))
    if (!destination.startsWith(path.resolve(targetRoot) + path.sep)) {
      throw new BackupError('备份路径越界。')
    }
    await mkdir(path.dirname(destination), { recursive: true })
    const handle = await open(destination, 'wx', 0o600)
    try {
      let remaining = size
      while (remaining > 0) {
        const chunk = await take(Math.min(64 * 1024, remaining))
        await handle.write(chunk)
        remaining -= chunk.length
      }
    } finally {
      await handle.close()
    }
    const padding = (512 - (size % 512)) % 512
    if (padding > 0) await take(padding)
  }
  return { files, bytes: totalBytes }
}

async function swapDirectory(source: string, target: string) {
  if (!(await exists(source))) return false
  const old = `${target}.pre-restore-${randomUUID().replaceAll('-', '').slice(0, 8)}`
  const hadTarget = await exists(target)
  if (hadTarget) await rename(target, old)
  try {
    await rename(source, target)
  } catch (error) {
    if (hadTarget && await exists(old)) await rename(old, target).catch(() => undefined)
    throw error
  }
  if (hadTarget) await rm(old, { recursive: true, force: true }).catch(() => undefined)
  return true
}

export async function restoreBackup(options: BackupOptions, id: string) {
  validateId(id)
  const verification = await verifyBackup(options.backupsDir, id)
  if (!verification.ok) throw new BackupError('备份校验失败，未执行恢复。', 409)
  const safety = await createBackup(options)
  const archive = path.join(options.backupsDir, `${id}.tar.gz`)
  const work = path.join(options.storageRoot, 'restores', `${id}-${randomUUID().replaceAll('-', '').slice(0, 8)}`)
  await mkdir(work, { recursive: true, mode: 0o700 })
  let extracted
  try {
    extracted = await extractArchive(archive, work)
    const restoredContent = await swapDirectory(path.join(work, 'content'), options.contentRoot)
    const restoredMedia = await swapDirectory(path.join(work, 'storage', 'media'), options.mediaRoot)
    const restoredPrivate = await swapDirectory(path.join(work, 'storage', 'private-media'), options.privateMediaRoot)
    const metadataFile = path.join(work, 'storage', 'media-library.json')
    if (await exists(metadataFile)) {
      await copyFile(metadataFile, path.join(options.storageRoot, 'media-library.json'))
    }
    const databaseFile = path.join(work, 'storage', 'northframe.db')
    let restartRequired = false
    if (await exists(databaseFile)) {
      const pending = path.join(options.storageRoot, 'northframe.db.restore-pending')
      await copyFile(databaseFile, `${pending}.tmp`)
      await rename(`${pending}.tmp`, pending)
      restartRequired = true
    }
    return {
      restored: true,
      restartRequired,
      safetyBackup: safety,
      files: extracted.files,
      bytes: extracted.bytes,
      contentRestored: restoredContent,
      mediaRestored: restoredMedia,
      privateMediaRestored: restoredPrivate,
    }
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Applied before the service opens SQLite on the next start after a restore. */
export async function applyPendingDatabaseRestore(storageRoot: string) {
  const pending = path.join(storageRoot, 'northframe.db.restore-pending')
  if (!(await exists(pending))) return false
  const database = path.join(storageRoot, 'northframe.db')
  for (const suffix of ['', '-wal', '-shm']) {
    await rm(`${database}${suffix}`, { force: true }).catch(() => undefined)
  }
  await rename(pending, database)
  return true
}
