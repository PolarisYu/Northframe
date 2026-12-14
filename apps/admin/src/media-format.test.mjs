import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterMediaItems,
  formatBytes,
  mediaAlt,
  mediaFileName,
  mediaHtml,
  mediaMarkdown,
  sortMediaItems,
} from './media-format.ts'

const item = {
  url: '/media/vanblog/photo%20one.webp',
  preview: '/media/vanblog/photo%20one.gallery-960.webp',
  bytes: 2048,
  modifiedAt: '2026-12-01T00:00:00.000Z',
  alt: '',
  caption: '',
}

test('byte sizes are readable', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB')
})

test('file names decode the last URL segment', () => {
  assert.equal(mediaFileName(item.url), 'photo one.webp')
  assert.equal(mediaFileName('/media/a/b.webp'), 'b.webp')
})

test('alt text falls back to the file name and snippets are safe', () => {
  assert.equal(mediaAlt(item), 'photo one.webp')
  assert.equal(mediaMarkdown(item), '![photo one.webp](/media/vanblog/photo%20one.webp)')
  assert.equal(
    mediaHtml(item, { ...item, alt: 'a "quote" & [bracket]', width: 800, height: 600, references: [] }),
    '<img src="/media/vanblog/photo%20one.webp" alt="a &quot;quote&quot; &amp; [bracket]" width="800" height="600">',
  )
  assert.equal(
    mediaMarkdown({ ...item, alt: '[草稿]' }),
    '![\\[草稿\\]](/media/vanblog/photo%20one.webp)',
  )
})

test('filtering matches names, metadata and orphans', () => {
  const withAlt = { ...item, alt: '海边日落' }
  assert.deepEqual(filterMediaItems([item, withAlt], '日落', false, new Set()), [withAlt])
  assert.deepEqual(filterMediaItems([item], 'photo one', false, new Set()), [item])
  assert.deepEqual(filterMediaItems([item], '', true, new Set([item.url])), [item])
  assert.deepEqual(filterMediaItems([item], '', true, new Set()), [])
})

test('sorting covers date, size and name', () => {
  const older = { ...item, url: '/media/a.webp', bytes: 100, modifiedAt: '2026-01-01T00:00:00.000Z' }
  const bigger = { ...item, url: '/media/z.webp', bytes: 9000, modifiedAt: '2026-06-01T00:00:00.000Z' }
  assert.deepEqual(sortMediaItems([older, bigger], 'size').map((entry) => entry.url), ['/media/z.webp', '/media/a.webp'])
  assert.deepEqual(sortMediaItems([older, bigger], 'recent').map((entry) => entry.url), ['/media/z.webp', '/media/a.webp'])
  assert.deepEqual(sortMediaItems([bigger, older], 'name').map((entry) => entry.url), ['/media/a.webp', '/media/z.webp'])
})
