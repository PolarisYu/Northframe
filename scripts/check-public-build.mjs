import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const outputRoot = path.resolve(process.argv[2] ?? 'apps/web/out')
const privateCanaries = [
  'PRIVATE_CANARY_TITLE_7f37a2',
  'PRIVATE_CANARY_SUMMARY_c904d1',
  'PRIVATE_CANARY_BODY_41d8bc',
  'private-canary',
  'DRAFT_CANARY_TITLE_25d921',
  'DRAFT_CANARY_SUMMARY_661e0c',
  'DRAFT_CANARY_BODY_6b93ef',
  'draft-canary',
  'ZGVtby1zYWx0LW5vdC1mb3ItcHJvZA==',
]
const leaks = new Set()
const sourceMaps = []
let fileCount = 0

async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symbolic link in public build: ${filePath}`)
    if (entry.isDirectory()) {
      await scan(filePath)
      continue
    }
    if (!entry.isFile()) continue
    fileCount += 1
    if (filePath.endsWith('.map')) sourceMaps.push(filePath)
    const info = await stat(filePath)
    if (info.size > 128 * 1024 * 1024) throw new Error(`Unexpectedly large public file: ${filePath}`)
    const content = await readFile(filePath)
    for (const canary of privateCanaries) {
      if (content.includes(Buffer.from(canary))) leaks.add(canary)
    }
  }
}

await scan(outputRoot)
if (leaks.size > 0 || sourceMaps.length > 0) {
  if (leaks.size > 0) console.error('Private/draft canaries found in public output:', [...leaks])
  if (sourceMaps.length > 0) console.error('Browser sourcemaps found:', sourceMaps)
  process.exitCode = 1
} else {
  console.log(`Public artifact isolation passed: ${fileCount} files, no private/draft canaries or sourcemaps.`)
}
