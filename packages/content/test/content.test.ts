import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { loadPublicPosts, publicPostSummaries } from '../src/index'

const validMetadata = `
title: Example
slug: example
summary: Example summary
publishedAt: 2026-01-01T00:00:00Z
category: Test
visibility: public
`

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-content-'))
  await mkdir(path.join(root, 'posts'), { recursive: true })
  t.after(async () => rm(root, { recursive: true, force: true }))
  return root
}

test('loads and sorts public Markdown without reading sibling private stores', async (t) => {
  const root = await fixture(t)
  await writeFile(path.join(root, 'posts', 'example.md'), `---${validMetadata}---\n\nPublic body\n\n<!-- more -->\n\nRest`)
  await writeFile(path.join(root, 'private-do-not-read.md'), 'PRIVATE_CANARY')

  const posts = await loadPublicPosts(root)
  assert.equal(posts.length, 1)
  assert.equal(posts[0]?.metadata.slug, 'example')
  assert.equal(posts[0]?.excerpt, 'Public body')
  assert.equal(JSON.stringify(publicPostSummaries(posts)).includes('PRIVATE_CANARY'), false)
})

test('rejects password-protected content in the public store', async (t) => {
  const root = await fixture(t)
  await writeFile(
    path.join(root, 'posts', 'example.md'),
    `---\ntitle: Secret\nslug: example\nsummary: Secret\npublishedAt: 2026-01-01T00:00:00Z\ncategory: Test\nvisibility: password\npasswordHash: scrypt$c2FsdA==$${'a'.repeat(64)}\n---\n\nSecret`,
  )
  await assert.rejects(loadPublicPosts(root))
})

test('rejects filename/slug mismatch and duplicate front matter keys', async (t) => {
  const root = await fixture(t)
  await writeFile(path.join(root, 'posts', 'wrong-name.md'), `---${validMetadata}---\n\nBody`)
  await assert.rejects(loadPublicPosts(root), /filename must match slug/)

  await rm(path.join(root, 'posts', 'wrong-name.md'))
  await writeFile(
    path.join(root, 'posts', 'example.md'),
    `---\ntitle: One\ntitle: Two\nslug: example\nsummary: Example\npublishedAt: 2026-01-01T00:00:00Z\ncategory: Test\n---\n\nBody`,
  )
  await assert.rejects(loadPublicPosts(root))
})

test('article templates default to metro-technical and reject unknown values', async (t) => {
  const root = await fixture(t)
  await writeFile(path.join(root, 'posts', 'example.md'), `---${validMetadata}---\n\nBody`)
  const posts = await loadPublicPosts(root)
  assert.equal(posts[0]?.metadata.template, 'metro-technical')

  await rm(path.join(root, 'posts', 'example.md'))
  for (const template of ['editorial-serif', 'swiss-research', 'photo-journal', 'project-log']) {
    await writeFile(
      path.join(root, 'posts', 'example.md'),
      `---${validMetadata.replace('visibility: public', `template: ${template}\nvisibility: public`)}---\n\nBody`,
    )
    const selected = await loadPublicPosts(root)
    assert.equal(selected[0]?.metadata.template, template, template)
  }

  await rm(path.join(root, 'posts', 'example.md'))
  await writeFile(
    path.join(root, 'posts', 'example.md'),
    `---${validMetadata.replace('visibility: public', 'template: wild-theme\nvisibility: public')}---\n\nBody`,
  )
  await assert.rejects(loadPublicPosts(root))
})

test('cover crop positions are optional centre-relative offsets within bounds', async (t) => {
  const root = await fixture(t)
  const withPosition = (position: string) => (
    validMetadata.replace('visibility: public', `cover: /media/aa/bb/cover.webp\ncoverPosition:\n  x: ${position.split(',')[0]}\n  y: ${position.split(',')[1]}\nvisibility: public`)
  )

  await writeFile(path.join(root, 'posts', 'example.md'), `---${withPosition('12,-8')}---\n\nBody`)
  const posts = await loadPublicPosts(root)
  assert.deepEqual(posts[0]?.metadata.coverPosition, { x: 12, y: -8 })

  for (const invalid of ['51,0', '-51,0', '0,51', '0,-51']) {
    await rm(path.join(root, 'posts', 'example.md'))
    await writeFile(path.join(root, 'posts', 'example.md'), `---${withPosition(invalid)}---\n\nBody`)
    await assert.rejects(loadPublicPosts(root))
  }

  await rm(path.join(root, 'posts', 'example.md'))
  await writeFile(
    path.join(root, 'posts', 'example.md'),
    `---${validMetadata.replace('visibility: public', 'cover: /media/aa/bb/cover.webp\ncoverPosition:\n  x: 0\n  y: 0\n  z: 1\nvisibility: public')}---\n\nBody`,
  )
  await assert.rejects(loadPublicPosts(root))
})

test('unlisted posts are buildable but excluded from public summaries', async (t) => {  const root = await fixture(t)
  await writeFile(
    path.join(root, 'posts', 'example.md'),
    `---${validMetadata.replace('visibility: public', 'visibility: unlisted')}---\n\nBody`,
  )
  const posts = await loadPublicPosts(root)
  assert.equal(posts.length, 1)
  assert.equal(publicPostSummaries(posts).length, 0)
})
