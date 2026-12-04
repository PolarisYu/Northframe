/**
 * Read-only Markdown fidelity check for the Vditor IR editor.
 *
 * Usage:
 *   npm run check:editor-fidelity -- --dir "<vanblog-backup-dir>"
 *
 * The legacy corpus is never copied into the repository. The script reports
 * byte-level differences caused by Vditor's Lute serialiser after Northframe's
 * normalisation layer, and fails when serialisation does not converge or when
 * the input is not valid UTF-8 text.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serializeVditorIr } from '../apps/admin/src/editor/vditor-serialization.ts'

const require = createRequire(import.meta.url)
const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const luteEntry = path.join(repoRoot, 'node_modules/vditor/dist/js/lute/lute.min.js')
require(luteEntry)
const Lute = globalThis.Lute

function createLute() {
  const lute = Lute.New()
  lute.SetSanitize(true)
  lute.SetCallout(true)
  lute.SetHeadingID(true)
  lute.SetInlineMath(true)
  lute.SetFootnotes(true)
  lute.SetGFMAutoLink(false)
  lute.SetVditorCodeBlockPreview(true)
  lute.SetVditorMathBlockPreview(true)
  lute.SetAutoSpace(false)
  lute.SetFixTermTypo(false)
  lute.SetChineseParagraphBeginningSpace(false)
  lute.SetRenderListStyle(false)
  return lute
}

function roundtrip(markdown) {
  const lute = createLute()
  return serializeVditorIr(lute.Md2VditorIRDOM(markdown), lute)
}

function plainRenderedText(markdown) {
  const lute = createLute()
  return lute
    .Md2HTML(markdown)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function lcsDiff(a, b) {
  const la = a.split('\n')
  const lb = b.split('\n')
  const n = la.length
  const m = lb.length
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = la[i] === lb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const removed = []
  const added = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (la[i] === lb[j]) { i += 1; j += 1 }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { removed.push({ line: i + 1, text: la[i] }); i += 1 }
    else { added.push({ line: j + 1, text: lb[j] }); j += 1 }
  }
  while (i < n) { removed.push({ line: i + 1, text: la[i] }); i += 1 }
  while (j < m) { added.push({ line: j + 1, text: lb[j] }); j += 1 }
  return { removed, added }
}

function listMarkdown(dir) {
  const found = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue
      found.push(...listMarkdown(full))
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      found.push(full)
    }
  }
  return found
}

function parseArgs(argv) {
  const args = { dir: null, json: false, samples: 4 }
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i]
    if (value === '--dir') args.dir = argv[++i]
    else if (value === '--json') args.json = true
    else if (value === '--samples') args.samples = Number(argv[++i]) || 4
    else if (value === '--help' || value === '-h') args.help = true
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
if (args.help || !args.dir) {
  console.log('Usage: npm run check:editor-fidelity -- --dir <markdown-directory> [--json] [--samples N]')
  process.exit(args.help ? 0 : 1)
}
if (!fs.existsSync(args.dir)) {
  console.error(`Directory not found: ${args.dir}`)
  process.exit(1)
}

const files = listMarkdown(args.dir)
const results = []
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8')
  const relative = path.relative(args.dir, file)
  const record = { file: relative, bytes: source.length }
  if (source.includes('\uFFFD')) record.invalidUtf8 = true
  try {
    const once = roundtrip(source)
    const twice = roundtrip(once)
    const diff = lcsDiff(source, once)
    record.removedLines = diff.removed.length
    record.addedLines = diff.added.length
    record.convergent = twice === once
    record.textChanged = plainRenderedText(source) !== plainRenderedText(once)
    record.samples = {
      removed: diff.removed.slice(0, args.samples),
      added: diff.added.slice(0, args.samples),
    }
  } catch (error) {
    record.error = String(error)
  }
  results.push(record)
}

const failures = results.filter((r) => r.error || r.invalidUtf8 || r.convergent === false)
const textFailures = results.filter((r) => r.textChanged)
const summary = {
  directory: args.dir,
  files: results.length,
  byteIdentical: results.filter((r) => r.removedLines === 0 && r.addedLines === 0).length,
  convergent: results.filter((r) => r.convergent).length,
  textUnchanged: results.filter((r) => r.textChanged === false).length,
  failed: failures.length,
  textFailed: textFailures.length,
  removedLines: results.reduce((sum, r) => sum + (r.removedLines ?? 0), 0),
  addedLines: results.reduce((sum, r) => sum + (r.addedLines ?? 0), 0),
}

if (args.json) {
  console.log(JSON.stringify({ summary, results }, null, 2))
} else {
  for (const record of results) {
    if (!record.samples) continue
    const marker = record.convergent ? ' ' : '!'
    const textMarker = record.textChanged ? 'TEXT' : '    '
    console.log(
      `${marker} ${textMarker} ${String(record.removedLines).padStart(4)} - / ${String(record.addedLines).padStart(4)} +  ${record.file}`,
    )
    for (const line of record.samples.removed) console.log(`      - ${JSON.stringify(line.text.slice(0, 120))}`)
    for (const line of record.samples.added) console.log(`      + ${JSON.stringify(line.text.slice(0, 120))}`)
  }
  console.log('')
  console.log(JSON.stringify(summary, null, 2))
}

if (failures.length > 0 || textFailures.length > 0) process.exitCode = 1
