import assert from 'node:assert/strict'
import test from 'node:test'
import { collectPreviewTocCore } from './preview-toc-core.ts'

function fakeExtract(markdown) {
  const headings = []
  for (const line of markdown.split('\n')) {
    const match = /^(##|###) (.+)$/.exec(line)
    if (match) headings.push({ text: match[2], level: match[1].length })
  }
  return headings
}

function slugify(text) {
  return text.trim().toLowerCase().replace(/\s+/g, '-')
}

test('preview TOC allocates unique ids in document order', () => {
  const blocks = [
    { text: '## 第一节 概览\n正文' },
    { text: '### 重复名称' },
    { text: '## 第一节 概览\n正文' },
  ]
  const entries = collectPreviewTocCore(blocks, new Map(), { extract: fakeExtract, slugify })
  assert.deepEqual(entries.map((entry) => entry.text), ['第一节 概览', '重复名称', '第一节 概览'])
  assert.deepEqual(entries.map((entry) => entry.level), [2, 3, 2])
  assert.equal(new Set(entries.map((entry) => entry.id)).size, 3)
})

test('preview TOC cache reuses untouched blocks and only extracts edited blocks', () => {
  let calls = 0
  const extract = (markdown) => {
    calls += 1
    return fakeExtract(markdown)
  }
  const blocks = [
    { text: '## A\nbody' },
    { text: '### B' },
    { text: 'plain' },
  ]
  const cache = new Map()
  collectPreviewTocCore(blocks, cache, { extract, slugify })
  assert.equal(calls, 3)
  assert.equal(cache.size, 3)

  collectPreviewTocCore(blocks, cache, { extract, slugify })
  assert.equal(calls, 3)

  const edited = blocks.map((block, index) => (
    index === 1 ? { ...block, text: '### B（已编辑）' } : block
  ))
  const entries = collectPreviewTocCore(edited, cache, { extract, slugify })
  assert.equal(calls, 4)
  assert.equal(entries[1].text, 'B（已编辑）')
})

test('preview TOC cache prunes superseded drafts without evicting current blocks', () => {
  const blocks = [
    { text: '## A' },
    { text: '### B' },
    { text: '### C' },
  ]
  const cache = new Map()
  const options = { extract: fakeExtract, slugify, maxEntries: 2 }
  // All three current block keys are retained even though the budget is 2.
  collectPreviewTocCore(blocks, cache, options)
  assert.equal(cache.size, 3)
  // Editing one block adds a new key and prunes the superseded block key.
  const edited = blocks.map((block, index) => (
    index === 0 ? { ...block, text: '## A（编辑中）' } : block
  ))
  const entries = collectPreviewTocCore(edited, cache, options)
  assert.equal(cache.size, 3)
  assert.equal(cache.has('## A'), false)
  assert.equal(cache.has('## A（编辑中）'), true)
  assert.equal(entries[0].text, 'A（编辑中）')
})
