import assert from 'node:assert/strict'
import test from 'node:test'
import { parse } from 'yaml'
import { KEY_ORDER, composeDocument, splitDocument, tagsToText, textToTags } from './article-document.ts'

const fields = {
  title: '测试标题',
  slug: 'sample',
  summary: '一段导语，用来验证 front matter 的重组不会丢字段。',
  publishedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '',
  category: '电子',
  tags: ['STM32', '硬件'],
  cover: '',
  coverPosition: { x: 0, y: 0 },
  top: 0,
  template: 'metro-technical',
  visibility: 'public',
}

test('splitting keeps the body byte-for-byte', () => {
  const source = ['---', 'title: A', 'slug: a', '---', '', '## 小节', '', '正文。', ''].join('\n')
  const parts = splitDocument(source)
  assert.equal(parts?.front, 'title: A\nslug: a')
  // The single separating blank line after the delimiter is not part of the body.
  assert.equal(parts?.body, '## 小节\n\n正文。\n')
  assert.equal(splitDocument('no front matter'), null)
})

test('composing keeps the canonical key order and drops empty fields', () => {
  const output = composeDocument(fields, '\n\n正文开始\n')
  assert.ok(output.startsWith('---\n'))
  const parts = splitDocument(output)
  assert.ok(parts)
  const parsed = parse(parts.front)
  assert.equal(parsed.title, '测试标题')
  assert.equal(parsed.slug, 'sample')
  assert.deepEqual(parsed.tags, ['STM32', '硬件'])
  assert.equal(parsed.cover, undefined)
  assert.equal(parsed.updatedAt, undefined)
  assert.equal(parts.body, '正文开始\n')

  const order = Object.keys(parsed)
  const expected = KEY_ORDER.filter((key) => key in parsed)
  assert.deepEqual(order, [...expected])
  assert.deepEqual(order, ['title', 'slug', 'summary', 'publishedAt', 'category', 'tags', 'top', 'template', 'visibility'])
})

test('cover crop position is stored beside cover and omitted at the centre', () => {
  const centred = composeDocument({ ...fields, cover: '/media/aa/bb/cover.webp' }, 'Body')
  assert.equal(parse(splitDocument(centred)?.front).coverPosition, undefined)

  const cropped = composeDocument(
    { ...fields, cover: '/media/aa/bb/cover.webp', coverPosition: { x: 12, y: -8 } },
    'Body',
  )
  const parsed = parse(splitDocument(cropped)?.front)
  assert.deepEqual(parsed.coverPosition, { x: 12, y: -8 })
  assert.deepEqual(Object.keys(parsed), [
    'title', 'slug', 'summary', 'publishedAt', 'category', 'tags', 'cover', 'coverPosition', 'top', 'template', 'visibility',
  ])

  const withoutCover = composeDocument({ ...fields, cover: '', coverPosition: { x: 20, y: 20 } }, 'Body')
  assert.equal(parse(splitDocument(withoutCover)?.front).coverPosition, undefined)
})

test('CRLF front matter is accepted and normalized on write', () => {
  const source = '---\r\ntitle: A\r\nslug: a\r\n---\r\n正文'
  const parts = splitDocument(source)
  assert.equal(parts?.front, 'title: A\nslug: a')
  const output = composeDocument({ ...fields, title: 'A', slug: 'a' }, '正文')
  assert.ok(!output.includes('\r'))
})

test('tag helpers trim, dedupe and accept both comma styles', () => {
  assert.deepEqual(textToTags(' STM32, 硬件，STM32 , ,摄影'), ['STM32', '硬件', '摄影'])
  assert.equal(tagsToText(['STM32', '硬件']), 'STM32, 硬件')
  assert.deepEqual(textToTags(''), [])
})
