import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const outputRoot = path.resolve(process.argv[2] ?? 'apps/web/out')
const contentRoot = path.resolve(
  process.env.NORTHFRAME_PUBLIC_CONTENT_ROOT ?? 'examples/content/public',
)
const draftsRoot = path.resolve(
  process.env.NORTHFRAME_DRAFTS_ROOT ?? path.join(path.dirname(contentRoot), 'drafts'),
)
const privateRoot = path.resolve(
  process.env.NORTHFRAME_PRIVATE_CONTENT_ROOT ?? path.join(path.dirname(contentRoot), 'private'),
)
const exampleCanaries = [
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

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

async function walk(directory, visit, depth = 0) {
  if (depth > 8) return
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error?.code === 'ENOENT') return []
    throw error
  })
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) await walk(full, visit, depth + 1)
    else if (entry.isFile()) await visit(full, entry.name)
  }
}

function parseFrontMatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  if (!match) return { fields: {}, body: source }
  const fields = {}
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (!field) continue
    let value = (field[2] ?? '').trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    fields[field[1]] = value
  }
  return { fields, body: source.slice(match[0].length) }
}

function collectCanariesFromDocument(source, canaries) {
  const { fields, body } = parseFrontMatter(source)
  const title = fields.title ?? ''
  const summary = fields.summary ?? ''
  const passwordHash = fields.passwordHash ?? ''
  if (title.length >= 4) canaries.add(title)
  if (summary.length >= 12) canaries.add(summary)
  if (/^scrypt\$[A-Za-z0-9+/=]+\$[a-f0-9]{32,}$/i.test(passwordHash)) canaries.add(passwordHash)
  for (const match of body.matchAll(/\/private-media\/[A-Za-z0-9._/-]+/g)) {
    if (match[0].length >= 20) canaries.add(match[0])
  }
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.length < 32) continue
    if (line.startsWith('![') || line.startsWith('```') || /^https?:\/\//i.test(line)) continue
    // Long prose lines are strong fingerprints for a leaked draft/private body.
    if ([...line].length >= 16) canaries.add(line)
  }
}

const canaries = new Set(exampleCanaries)
const publicSlugs = new Set()
if (await exists(path.join(contentRoot, 'posts'))) {
  await walk(path.join(contentRoot, 'posts'), async (_full, name) => {
    if (name.endsWith('.md')) publicSlugs.add(name.slice(0, -3))
  })
}
for (const root of [draftsRoot, privateRoot]) {
  await walk(root, async (full, name) => {
    if (!name.endsWith('.md')) return
    const slug = name.slice(0, -3)
    // A promoted draft intentionally keeps a public copy with the same slug;
    // that published article is public input and must not trip the canary scan.
    if (publicSlugs.has(slug)) return
    const info = await stat(full)
    if (info.size > 2 * 1024 * 1024) return
    collectCanariesFromDocument(await readFile(full, 'utf8'), canaries)
  })
}
const canaryBuffers = [...canaries].map((value) => [value, Buffer.from(value)])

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
    for (const [canary, buffer] of canaryBuffers) {
      if (content.includes(buffer)) leaks.add(canary)
    }
  }
}

await scan(outputRoot)
if (leaks.size > 0 || sourceMaps.length > 0) {
  if (leaks.size > 0) {
    const shown = [...leaks].map((value) => (
      value.length > 80 ? `${value.slice(0, 77)}...` : value
    ))
    console.error('Private/draft canaries found in public output:', shown)
  }
  if (sourceMaps.length > 0) console.error('Browser sourcemaps found:', sourceMaps)
  process.exitCode = 1
} else {
  console.log(
    `Public artifact isolation passed: ${fileCount} files, ${canaries.size} canaries, no leaks or sourcemaps.`,
  )
}
