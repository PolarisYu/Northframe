#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
const SHA256_PATTERN = /^[a-f0-9]{64}$/

function parseArgs(argv) {
  const options = { backupsDir: 'storage/backups', destDir: '', latest: 1, keep: 0 }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--backups') options.backupsDir = argv[++index] ?? ''
    else if (arg === '--dest') options.destDir = argv[++index] ?? ''
    else if (arg === '--latest') options.latest = Number.parseInt(argv[++index] ?? '', 10)
    else if (arg === '--keep') options.keep = Number.parseInt(argv[++index] ?? '', 10)
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (options.help) return options
  if (!options.backupsDir) throw new Error('Missing --backups directory')
  if (!options.destDir) throw new Error('Missing --dest directory (mount an encrypted remote or local offsite volume)')
  if (!Number.isInteger(options.latest) || options.latest < 1 || options.latest > 20) throw new Error('--latest must be 1-20')
  if (!Number.isInteger(options.keep) || options.keep < 0 || options.keep > 100) throw new Error('--keep must be 0-100')
  return options
}

async function hashFile(filePath) {
  const hash = createHash('sha256')
  await new Promise((resolve, reject) => {
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', resolve)
  })
  return hash.digest('hex')
}

async function exists(target) {
  try {
    await lstat(target)
    return true
  } catch {
    return false
  }
}

async function chmodBestEffort(target, mode) {
  await chmod(target, mode).catch(() => undefined)
}

async function loadCandidates(backupsDir) {
  let entries
  try {
    entries = await readdir(backupsDir, { withFileTypes: true })
  } catch (error) {
    throw new Error(`Cannot read backups directory: ${error instanceof Error ? error.message : String(error)}`)
  }
  const candidates = []
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink() || !entry.name.endsWith('.tar.gz')) continue
    const id = entry.name.slice(0, -'.tar.gz'.length)
    if (!ID_PATTERN.test(id)) continue
    const archivePath = path.join(backupsDir, entry.name)
    const sidecarPath = path.join(backupsDir, `${id}.json`)
    if (!(await exists(sidecarPath))) continue
    let manifest
    try {
      manifest = JSON.parse(await readFile(sidecarPath, 'utf8'))
    } catch {
      continue
    }
    if (!manifest || manifest.id !== id || manifest.file !== entry.name) continue
    if (typeof manifest.sha256 !== 'string' || !SHA256_PATTERN.test(manifest.sha256)) continue
    candidates.push({ id, archivePath, sidecarPath, manifest })
  }
  candidates.sort((left, right) => {
    const byTime = String(right.manifest.createdAt ?? '').localeCompare(String(left.manifest.createdAt ?? ''))
    return byTime !== 0 ? byTime : right.id.localeCompare(left.id)
  })
  return candidates
}

async function copyAtomic(source, target, mode) {
  const temp = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  try {
    await copyFile(source, temp)
    await chmodBestEffort(temp, mode)
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

async function pruneDestination(destDir, keep, protectedIds) {
  if (keep <= 0) return []
  const entries = await readdir(destDir, { withFileTypes: true })
  const archives = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.tar.gz')) continue
    const id = entry.name.slice(0, -'.tar.gz'.length)
    if (!ID_PATTERN.test(id)) continue
    const info = await stat(path.join(destDir, entry.name))
    archives.push({ id, mtimeMs: info.mtimeMs })
  }
  archives.sort((left, right) => right.mtimeMs - left.mtimeMs || right.id.localeCompare(left.id))
  const removed = []
  for (const item of archives.slice(keep)) {
    if (protectedIds.has(item.id)) continue
    await rm(path.join(destDir, `${item.id}.tar.gz`), { force: true })
    await rm(path.join(destDir, `${item.id}.json`), { force: true })
    removed.push(item.id)
  }
  return removed
}

export async function syncOffsiteBackup({ backupsDir, destDir, latest = 1, keep = 0 }) {
  const candidates = await loadCandidates(backupsDir)
  if (candidates.length === 0) throw new Error('No valid Northframe backup archives with matching sidecar manifests were found')
  await mkdir(destDir, { recursive: true })
  const destInfo = await lstat(destDir)
  if (!destInfo.isDirectory() || destInfo.isSymbolicLink()) {
    throw new Error('Destination must be a real directory (not a symbolic link)')
  }
  const selected = candidates.slice(0, latest)
  const copied = []
  const skipped = []
  const protectedIds = new Set(selected.map((item) => item.id))

  for (const entry of selected) {
    const sourceHash = await hashFile(entry.archivePath)
    if (sourceHash !== entry.manifest.sha256) {
      throw new Error(`Backup ${entry.id} failed SHA-256 verification before copy (expected ${entry.manifest.sha256}, got ${sourceHash})`)
    }
    const destArchive = path.join(destDir, path.basename(entry.archivePath))
    const destSidecar = path.join(destDir, `${entry.id}.json`)
    const existingHash = await exists(destArchive) ? await hashFile(destArchive) : null
    const sidecarSource = await readFile(entry.sidecarPath, 'utf8')
    const sidecarExisting = await exists(destSidecar) ? await readFile(destSidecar, 'utf8').catch(() => null) : null

    if (existingHash === entry.manifest.sha256 && sidecarExisting === sidecarSource) {
      skipped.push(entry.id)
      continue
    }
    if (existingHash !== entry.manifest.sha256) {
      await copyAtomic(entry.archivePath, destArchive, 0o600)
    }
    if (sidecarExisting !== sidecarSource) {
      const temp = `${destSidecar}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
      try {
        await writeFile(temp, sidecarSource, { mode: 0o600 })
        await chmodBestEffort(temp, 0o600)
        await rename(temp, destSidecar)
      } catch (error) {
        await rm(temp, { force: true }).catch(() => undefined)
        throw error
      }
    }
    const destinationHash = await hashFile(destArchive)
    if (destinationHash !== entry.manifest.sha256) {
      throw new Error(`Backup ${entry.id} failed SHA-256 verification after copy`)
    }
    copied.push(entry.id)
  }

  const removed = await pruneDestination(destDir, keep, protectedIds)
  return {
    backupsDir: path.resolve(backupsDir),
    destDir: path.resolve(destDir),
    copied,
    skipped,
    removed,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log('Usage: node scripts/sync-offsite-backup.mjs --backups storage/backups --dest <mounted-offsite-dir> [--latest 1] [--keep 0]')
    return
  }
  const result = await syncOffsiteBackup(options)
  console.log(JSON.stringify(result))
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
