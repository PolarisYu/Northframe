#!/usr/bin/env node
/**
 * Copy exported VanBlog images into the Northframe media tree using the
 * mapping produced by migrate-vanblog.mjs. Read-only with respect to the
 * export directory; missing files are reported, never guessed by extension.
 *
 * Usage:
 *   node scripts/import-vanblog-media.mjs \
 *     --report content/migration/vanblog-report.json \
 *     --export-dir "I:\Backup\Vanblog\export-img-2026-12-08\img" \
 *     --repo-root .
 */

import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
function arg(name, fallback) {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}

const reportPath = arg('report', 'content/migration/vanblog-report.json')
const exportDir = arg('export-dir')
const repoRoot = path.resolve(arg('repo-root', '.'))

if (!exportDir) {
  console.error('Usage: node scripts/import-vanblog-media.mjs --report <json> --export-dir <dir> [--repo-root .]')
  process.exit(2)
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
const exportFiles = fs.readdirSync(exportDir)
const byName = new Map(exportFiles.map((file) => [file, file]))
const byPrefix = new Map()
for (const file of exportFiles) {
  const prefix = file.split('.')[0]
  const list = byPrefix.get(prefix) ?? []
  list.push(file)
  byPrefix.set(prefix, list)
}

let copied = 0
const missing = []
const used = new Set()
for (const row of report.media.rows) {
  const sourceName = decodeURIComponent(path.posix.basename(row.source))
  let file = byName.get(sourceName)
  if (!file) {
    const candidates = byPrefix.get(sourceName.split('.')[0]) ?? []
    if (candidates.length === 1) file = candidates[0]
  }
  if (!file) {
    missing.push(row)
    continue
  }
  used.add(file)
  const target = path.join(repoRoot, row.targetFile)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(path.join(exportDir, file), target)
  copied += 1
}

console.log(`copied ${copied}, missing ${missing.length}, unused export files ${exportFiles.length - used.size}`)
for (const row of missing) console.log(`MISSING ${row.source} => ${row.target}`)
if (missing.length > 0) process.exitCode = 1
