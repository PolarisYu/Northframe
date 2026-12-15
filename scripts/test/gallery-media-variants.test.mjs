import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import sharp from 'sharp'

const script = path.resolve('scripts/generate-gallery-media-variants.mjs')

test('gallery backfill continues after corrupt media and stays idempotent', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-gallery-backfill-'))
  t.after(async () => rm(root, { recursive: true, force: true }))
  const input = await sharp({
    create: { width: 300, height: 200, channels: 3, background: '#3366cc' },
  }).webp().toBuffer()
  await writeFile(path.join(root, 'good.webp'), input)
  await writeFile(path.join(root, 'broken.webp'), 'not an image')

  const first = spawnSync(process.execPath, [script, root], { encoding: 'utf8' })
  assert.equal(first.status, 1, first.stderr)
  const summary = JSON.parse(first.stdout)
  assert.equal(summary.generated, 2)
  assert.equal(summary.skipped, 0)
  assert.equal(summary.failed.length, 1)
  assert.equal(summary.failed[0].file, 'broken.webp')
  for (const edge of [960, 1600]) {
    const variant = path.join(root, `good.gallery-${edge}.webp`)
    assert.ok((await stat(variant)).size > 0)
    const metadata = await sharp(await readFile(variant)).metadata()
    assert.equal(metadata.width, 300)
    assert.equal(metadata.height, 200)
  }

  const second = spawnSync(process.execPath, [script, root], { encoding: 'utf8' })
  assert.equal(second.status, 1, second.stderr)
  const rerun = JSON.parse(second.stdout)
  assert.equal(rerun.generated, 0)
  assert.equal(rerun.skipped, 2)
  assert.equal(rerun.failed.length, 1)

  const forced = spawnSync(process.execPath, [script, root, '--force'], { encoding: 'utf8' })
  assert.equal(forced.status, 1, forced.stderr)
  const rebuilt = JSON.parse(forced.stdout)
  assert.equal(rebuilt.generated, 2)
  assert.equal(rebuilt.skipped, 0)
  assert.equal(rebuilt.failed.length, 1)
})
