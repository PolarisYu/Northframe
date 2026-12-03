import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseInlineTokens,
  parsePreviewBlocks,
  safePreviewHref,
} from './safe-preview-model.ts'

test('raw HTML remains literal text instead of becoming preview markup', () => {
  const source = '<img src=x onerror="globalThis.pwned = true"><script>alert(1)</script>'
  const blocks = parsePreviewBlocks(source)

  assert.deepEqual(blocks, [{ type: 'paragraph', text: source }])
  assert.deepEqual(parseInlineTokens(source), [{ type: 'text', value: source }])
})

test('unsafe and network-relative link destinations are rejected', () => {
  assert.equal(safePreviewHref('javascript:alert(1)'), null)
  assert.equal(safePreviewHref('data:text/html,hello'), null)
  assert.equal(safePreviewHref('//example.com/tracking'), null)
  assert.equal(safePreviewHref('/\\example.com/tracking'), null)
  assert.equal(safePreviewHref('https://example.com/docs'), 'https://example.com/docs')
  assert.equal(safePreviewHref('mailto:editor@example.com'), 'mailto:editor@example.com')
  assert.equal(safePreviewHref('/post/safe/'), '/post/safe/')
  assert.equal(safePreviewHref('#heading'), '#heading')
})

test('inline tokens preserve code and mark unsafe links as blocked', () => {
  assert.deepEqual(parseInlineTokens('Use `const x = 1` and **bold**.'), [
    { type: 'text', value: 'Use ' },
    { type: 'code', value: 'const x = 1' },
    { type: 'text', value: ' and ' },
    { type: 'strong', value: 'bold' },
    { type: 'text', value: '.' },
  ])

  assert.deepEqual(parseInlineTokens('[click](javascript:alert)'), [
    { type: 'link', label: 'click', href: null },
  ])
  assert.deepEqual(parseInlineTokens('![private image](https://example.com/a.png)'), [
    { type: 'image', alt: 'private image' },
  ])
})

test('block parser handles long-document fixtures without executing constructs', () => {
  const blocks = parsePreviewBlocks([
    '## Heading',
    '',
    '- one',
    '- two',
    '',
    '```html',
    '<script>alert(1)</script>',
    '```',
    '',
    '$$',
    'x + y',
    '$$',
    '',
    '> quoted **text**',
  ].join('\n'))

  assert.deepEqual(blocks[0], { type: 'heading', level: 2, text: 'Heading' })
  assert.deepEqual(blocks[1], { type: 'list', ordered: false, items: ['one', 'two'] })
  assert.deepEqual(blocks[2], {
    type: 'code',
    language: 'html',
    code: '<script>alert(1)</script>',
  })
  assert.deepEqual(blocks[3], { type: 'math', code: 'x + y' })
  assert.deepEqual(blocks[4], { type: 'quote', text: 'quoted **text**' })
})

test('unclosed fences and math remain bounded source blocks', () => {
  assert.deepEqual(parsePreviewBlocks('```ts\nconst x = 1'), [
    { type: 'code', language: 'ts', code: 'const x = 1' },
  ])
  assert.deepEqual(parsePreviewBlocks('$$\nx + y'), [
    { type: 'math', code: 'x + y' },
  ])
})
