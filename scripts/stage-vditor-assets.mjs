import { cp, mkdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const source = path.join(root, 'node_modules', 'vditor', 'dist')
const target = path.join(root, 'apps', 'admin', 'public', 'vendor', 'vditor', 'dist')

const sourceStats = await stat(source).catch(() => null)
if (!sourceStats?.isDirectory()) {
  throw new Error(`Pinned Vditor distribution not found at ${source}`)
}

await rm(target, { recursive: true, force: true })
await mkdir(path.dirname(target), { recursive: true })
await cp(source, target, {
  recursive: true,
  filter(sourcePath) {
    return !sourcePath.endsWith('.map')
  },
})

console.log(`Staged self-hosted Vditor assets at ${path.relative(root, target)}`)
