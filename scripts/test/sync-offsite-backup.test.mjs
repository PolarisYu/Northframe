import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

const script = path.resolve('scripts/sync-offsite-backup.mjs')

async function writeBackup(root, id, contents, createdAt) {
  const bytes = Buffer.from(contents)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  await writeFile(path.join(root, `${id}.tar.gz`), bytes)
  await writeFile(path.join(root, `${id}.json`), JSON.stringify({
    id,
    file: `${id}.tar.gz`,
    createdAt,
    bytes: bytes.length,
    sha256,
    files: 1,
    contentFiles: 1,
    mediaFiles: 0,
    databaseBytes: 0,
  }))
  return sha256
}

test('offsite sync verifies checksums, copies sidecars and respects keep', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-offsite-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const backups = path.join(root, 'backups')
  const dest = path.join(root, 'offsite')
  const { mkdir } = await import('node:fs/promises')
  await mkdir(backups, { recursive: true })
  await mkdir(dest, { recursive: true })

  await writeBackup(backups, 'northframe-old', 'old archive bytes', '2026-12-20T00:00:00.000Z')
  const latestHash = await writeBackup(backups, 'northframe-new', 'new archive bytes', '2026-12-22T00:00:00.000Z')

  await writeFile(path.join(dest, 'northframe-ancient.tar.gz'), 'ancient')
  await writeFile(path.join(dest, 'northframe-ancient.json'), '{}')
  const ancient = new Date('2026-01-01T00:00:00.000Z')
  await utimes(path.join(dest, 'northframe-ancient.tar.gz'), ancient, ancient)
  await utimes(path.join(dest, 'northframe-ancient.json'), ancient, ancient)

  const first = spawnSync(process.execPath, [script, '--backups', backups, '--dest', dest, '--latest', '1', '--keep', '1'], { encoding: 'utf8' })
  assert.equal(first.status, 0, first.stderr)
  const result = JSON.parse(first.stdout)
  assert.deepEqual(result.copied, ['northframe-new'])
  assert.deepEqual(result.removed, ['northframe-ancient'])
  assert.equal(await readFile(path.join(dest, 'northframe-new.tar.gz'), 'utf8'), 'new archive bytes')
  assert.equal(JSON.parse(await readFile(path.join(dest, 'northframe-new.json'), 'utf8')).sha256, latestHash)
  await assert.rejects(stat(path.join(dest, 'northframe-ancient.tar.gz')))

  const second = spawnSync(process.execPath, [script, '--backups', backups, '--dest', dest, '--latest', '1'], { encoding: 'utf8' })
  assert.equal(second.status, 0, second.stderr)
  assert.deepEqual(JSON.parse(second.stdout).skipped, ['northframe-new'])

  await writeFile(path.join(backups, 'northframe-new.tar.gz'), 'tampered')
  const tampered = spawnSync(process.execPath, [script, '--backups', backups, '--dest', dest, '--latest', '1'], { encoding: 'utf8' })
  assert.equal(tampered.status, 1)
  assert.match(tampered.stderr, /SHA-256/)
  assert.equal(await readFile(path.join(dest, 'northframe-new.tar.gz'), 'utf8'), 'new archive bytes')
})
