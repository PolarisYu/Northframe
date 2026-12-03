import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { normalizeStaticExport } from '../normalize-static-export.mjs'

test('flattens Windows-style RSC payload directories without touching other files', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-export-'))
  t.after(async () => rm(root, { recursive: true, force: true }))

  const nested = path.join(root, 'post', '__next.post', '$d$slug')
  await mkdir(nested, { recursive: true })
  await writeFile(path.join(nested, '__PAGE__.txt'), 'page-payload')
  await writeFile(path.join(nested, 'index.txt'), 'index-payload')
  await writeFile(path.join(root, 'post', 'index.html'), '<h1>Post</h1>')
  await writeFile(path.join(root, '__next._tree.txt'), 'tree')

  const result = await normalizeStaticExport(root)
  assert.equal(result.flattenedFiles, 2)
  assert.equal(await readFile(path.join(root, 'post', '__next.post.$d$slug.__PAGE__.txt'), 'utf8'), 'page-payload')
  assert.equal(await readFile(path.join(root, 'post', '__next.post.$d$slug.index.txt'), 'utf8'), 'index-payload')
  assert.equal(await readFile(path.join(root, 'post', 'index.html'), 'utf8'), '<h1>Post</h1>')
  assert.equal(await readFile(path.join(root, '__next._tree.txt'), 'utf8'), 'tree')
  await assert.rejects(stat(path.join(root, 'post', '__next.post')))
})
