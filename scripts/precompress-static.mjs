import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const outputRoot = path.resolve(process.argv[2] ?? 'apps/web/out')
const compressible = new Set(['.html', '.js', '.css', '.json', '.xml', '.txt', '.svg', '.webmanifest'])
const minimumBytes = 512

let files = 0
let rawBytes = 0
let brotliBytes = 0
let gzipBytes = 0

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await walk(filePath)
      continue
    }
    if (!entry.isFile()) continue
    if (!compressible.has(path.extname(entry.name).toLowerCase())) continue
    const info = await stat(filePath)
    if (info.size < minimumBytes) continue

    const data = await readFile(filePath)
    const brotli = brotliCompressSync(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    })
    const gzip = gzipSync(data, { level: 9 })
    await writeFile(`${filePath}.br`, brotli)
    await writeFile(`${filePath}.gz`, gzip)

    files += 1
    rawBytes += data.length
    brotliBytes += brotli.length
    gzipBytes += gzip.length
  }
}

await walk(outputRoot)
console.log(
  `Precompressed ${files} files: ${(rawBytes / 1024).toFixed(0)} KiB raw, ` +
  `${(brotliBytes / 1024).toFixed(0)} KiB brotli, ${(gzipBytes / 1024).toFixed(0)} KiB gzip`,
)
