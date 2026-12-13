import { randomUUID } from 'node:crypto'
import { lstat, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const EDGES = [960, 1600]
const rootArgument = process.argv[2]
if (!rootArgument) {
  console.error('Usage: node scripts/generate-gallery-media-variants.mjs <media-root>')
  process.exit(2)
}

const root = await realpath(path.resolve(rootArgument))
let generated = 0
let skipped = 0

async function* mediaFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      yield* mediaFiles(full)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.webp') && !entry.name.includes('.gallery-')) {
      yield full
    }
  }
}

const failed = []
for await (const source of mediaFiles(root)) {
  try {
    const input = await readFile(source)
    for (const edge of EDGES) {
      const target = source.slice(0, -5) + `.gallery-${edge}.webp`
      if (await lstat(target).then(() => true, () => false)) {
        skipped++
        continue
      }
      const output = await sharp(input, { limitInputPixels: 40_000_000, animated: false })
        .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer()
      const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`)
      try {
        await writeFile(temporary, output, { flag: 'wx', mode: 0o644 })
        try {
          await rename(temporary, target)
        } catch (error) {
          if (!(await lstat(target).then(() => true, () => false))) throw error
        }
      } finally {
        await rm(temporary, { force: true })
      }
      generated++
      if (generated % 25 === 0) console.log(`Generated ${generated} gallery variants…`)
    }
  } catch (error) {
    failed.push({ file: path.relative(root, source), error: error instanceof Error ? error.message : String(error) })
  }
}

console.log(JSON.stringify({ root, generated, skipped, failed }, null, 2))
if (failed.length > 0) process.exitCode = 1
