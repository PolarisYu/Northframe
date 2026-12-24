import assert from 'node:assert/strict'
import test from 'node:test'
import { parse } from 'yaml'
import { KEY_ORDER, composeDocument, fieldsFromMetadata, previewFromMarkdown, splitDocument, starterDraftDocument, tagsToText, textToTags } from './article-document.ts'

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

test('new article drafts start as a minimal, valid server draft', () => {
  const markdown = starterDraftDocument('new-post', new Date('2026-12-24T08:00:00.000Z'))
  const parts = splitDocument(markdown)
  assert.ok(parts)
  const metadata = parse(parts.front)
  assert.equal(metadata.title, 'new-post')
  assert.equal(metadata.slug, 'new-post')
  assert.equal(metadata.publishedAt, '2026-12-24T08:00:00.000Z')
  assert.equal(metadata.category, '随笔')
  assert.equal(metadata.template, 'metro-technical')
  assert.equal(metadata.visibility, 'public')
  assert.equal(parts.body, '# new-post\n\n')
  const roundTrip = fieldsFromMetadata(metadata, 'new-post')
  assert.equal(composeDocument(roundTrip, parts.body), markdown)
})

test('tag helpers trim, dedupe and accept both comma styles', () => {
  assert.deepEqual(textToTags(' STM32, 硬件，STM32 , ,摄影'), ['STM32', '硬件', '摄影'])
  assert.equal(tagsToText(['STM32', '硬件']), 'STM32, 硬件')
  assert.deepEqual(textToTags(''), [])
})

test('template preview metadata follows front matter and falls back safely', () => {
  const markdown = [
    '---',
    'title: Serif Preview',
    'slug: serif-preview',
    'summary: A long enough summary for the preview header.',
    'publishedAt: 2026-01-02T03:04:05.000Z',
    'category: Design',
    'tags: [Layout, Preview]',
    'cover: /media/aa/bb/cover.webp',
    'coverPosition: { x: 12, y: -8 }',
    'template: editorial-serif',
    'visibility: public',
    '---',
    '',
    '## First chapter',
    '',
    'Body text.',
    '',
  ].join('\n')
  const preview = previewFromMarkdown(markdown)
  assert.equal(preview.metadata.title, 'Serif Preview')
  assert.equal(preview.metadata.template, 'editorial-serif')
  assert.deepEqual(preview.metadata.tags, ['Layout', 'Preview'])
  assert.deepEqual(preview.metadata.coverPosition, { x: 12, y: -8 })
  assert.equal(preview.content, '## First chapter\n\nBody text.\n')

  const fallback = previewFromMarkdown('---\ntitle: Unknown\ntemplate: not-a-template\n---\nBody')
  assert.equal(fallback.metadata.template, 'metro-technical')
  assert.equal(fallback.metadata.title, 'Unknown')

  const bare = previewFromMarkdown('# No front matter')
  assert.equal(bare.metadata.template, 'metro-technical')
  assert.equal(bare.metadata.title, '未命名草稿')
  assert.equal(bare.content, '# No front matter')
})
