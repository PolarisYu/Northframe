import { readdir, rename, rmdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Work around Next.js static-export RSC path generation on Windows.
 * Upstream: https://github.com/vercel/next.js/issues/85374
 * Pending fix: https://github.com/vercel/next.js/pull/99058
 */
export async function normalizeStaticExport(outputRoot) {
  const root = path.resolve(outputRoot)
  const moves = []
  const generatedDirectories = new Set()

  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name)
      const relative = path.relative(root, entryPath)
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`Export path escapes output root: ${entryPath}`)
      }
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symbolic link: ${entryPath}`)
      if (entry.isDirectory()) {
        await visit(entryPath)
      } else if (entry.isFile()) {
        const segments = relative.split(path.sep)
        const prefixIndex = segments.findIndex((segment) => segment.startsWith('__next.'))
        if (prefixIndex < 0 || prefixIndex >= segments.length - 1) continue
        const prefixDirectory = path.join(root, ...segments.slice(0, prefixIndex + 1))
        const flattened = [
          ...segments.slice(0, prefixIndex),
          segments.slice(prefixIndex).join('.'),
        ]
        const target = path.join(root, ...flattened)
        if (target === entryPath) continue
        moves.push({ source: entryPath, target })
        generatedDirectories.add(prefixDirectory)
      }
    }
  }

  await visit(root)
  for (const move of moves) {
    await rename(move.source, move.target)
  }

  // Remove only directories proven to be Windows-generated RSC path fragments.
  // Any unexpected remaining file fails closed rather than being deleted.
  for (const directory of generatedDirectories) {
    await removeEmptyTree(directory)
  }

  return { flattenedFiles: moves.length }
}

async function removeEmptyTree(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      throw new Error(`Unexpected remaining export entry: ${path.join(directory, entry.name)}`)
    }
    await removeEmptyTree(path.join(directory, entry.name))
  }
  await rmdir(directory)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const outputRoot = process.argv[2] ?? 'apps/web/out'
  const result = await normalizeStaticExport(outputRoot)
  console.log(`Static export normalization: ${result.flattenedFiles} RSC payload files flattened.`)
}
