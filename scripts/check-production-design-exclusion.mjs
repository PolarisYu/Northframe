import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const outputRoot = path.resolve(process.argv[2] ?? 'apps/web/out')
const failures = []

async function exists(filePath) {
  try {
    await stat(filePath)
    return true
  } catch {
    return false
  }
}

if (await exists(path.join(outputRoot, 'design'))) {
  failures.push('Production output contains the /design route')
}

const homepage = await readFile(path.join(outputRoot, 'index.html'), 'utf8')
if (homepage.includes('href="/design')) {
  failures.push('Production navigation contains a design-preview link')
}

async function scanForDesignAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) await scanForDesignAssets(filePath)
    if (!entry.isFile()) continue
    if (/^(?:photo-0[1-4]|pixiv-|travel-).+\.(?:webp|png|jpe?g|avif)$/i.test(entry.name)) {
      failures.push(`Production output contains a retired third-party/real-photo asset: ${filePath}`)
    }
  }
}

await scanForDesignAssets(outputRoot)
if (failures.length > 0) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log('Production design-preview exclusion passed: routes, navigation, and assets are absent.')
}
