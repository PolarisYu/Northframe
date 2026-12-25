import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { parse as parseYaml } from 'yaml'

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

function scalarField(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function parseFrontMatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  if (!match) return { fields: {}, body: source }
  const raw = match[1] ?? ''
  try {
    const parsed = parseYaml(raw, { uniqueKeys: true, maxAliasCount: 0 })
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { fields: parsed, body: source.slice(match[0].length) }
    }
  } catch {
    // In-progress drafts can contain incomplete YAML. Fall back to a
    // conservative single-line scan so existing canaries remain covered.
  }
  const fields = {}
  for (const line of raw.split(/\r?\n/)) {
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
  const title = scalarField(fields.title)
  const summary = scalarField(fields.summary)
  const passwordHash = scalarField(fields.passwordHash)
  const slug = scalarField(fields.slug)
  if (title.length >= 4) canaries.add(title)
  if (summary.length >= 12) canaries.add(summary)
  if (/^scrypt\$[A-Za-z0-9+/=]+\$[a-f0-9]{32,}$/i.test(passwordHash)) canaries.add(passwordHash)
  if (/^[a-z0-9][a-z0-9-]{5,}$/.test(slug)) canaries.add(slug)
  for (const match of source.matchAll(/\/private-media\/[A-Za-z0-9._/-]+/g)) {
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
const publicSources = new Map()
if (await exists(path.join(contentRoot, 'posts'))) {
  await walk(path.join(contentRoot, 'posts'), async (full, name) => {
    if (name.endsWith('.md')) publicSources.set(name.slice(0, -3), full)
  })
}
for (const root of [draftsRoot, privateRoot]) {
  await walk(root, async (full, name) => {
    if (!name.endsWith('.md')) return
    const slug = name.slice(0, -3)
    const info = await stat(full)
    if (info.size > 2 * 1024 * 1024) return
    const candidates = new Set()
    collectCanariesFromDocument(await readFile(full, 'utf8'), candidates)
    // A promoted draft intentionally keeps a public copy with the same slug.
    // Only ignore candidates that already exist verbatim in the public source;
    // unique fields or body lines added to the draft remain canaries.
    const publicSource = publicSources.get(slug)
    if (publicSource) {
      const publicText = await readFile(publicSource, 'utf8')
      for (const candidate of [...candidates]) {
        if (publicText.includes(candidate)) candidates.delete(candidate)
      }
    }
    for (const candidate of candidates) canaries.add(candidate)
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
    // Never echo private/draft fingerprints into build logs or release status.
    console.error(
      `Private/draft canary fingerprints found in public output: ${leaks.size} match(es); values redacted.`,
    )
  }
  if (sourceMaps.length > 0) console.error('Browser sourcemaps found:', sourceMaps)
  process.exitCode = 1
} else {
  console.log(
    `Public artifact isolation passed: ${fileCount} files, ${canaries.size} canaries, no leaks or sourcemaps.`,
  )
}
