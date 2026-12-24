import assert from 'node:assert/strict'
import test from 'node:test'
import { highlightMarkdown, type HighlightKind } from '../src/highlight'

const sample = [
  '# Title',
  '',
  'Inline `code`, **strong**, *emphasis*, ~~gone~~ and [link](https://example.test) plus <https://auto.test>.',
  '',
  '```ts',
  'const value = "# not a heading **not strong**"',
  '```',
  '',
  '> quoted **text**',
  '- [x] done task',
  '1. numbered',
  '---',
  ':::tip[Note]',
  'directive body',
  ':::',
  '',
  'snake_case_stays_plain',
  '',
].join('\n')

function collect(kind: HighlightKind) {
  return highlightMarkdown(sample).filter((token) => token.kind === kind).map((token) => token.text)
}

test('highlighting is lossless for every character including trailing newlines', () => {
  assert.equal(highlightMarkdown(sample).map((token) => token.text).join(''), sample)
  assert.equal(highlightMarkdown('').length, 0)
  const crlf = '# A\r\n\r\nbody\r\n'
  assert.equal(highlightMarkdown(crlf).map((token) => token.text).join(''), crlf)
})

test('block constructs and inline markdown produce the expected token kinds', () => {
  assert.ok(collect('heading').some((text) => text.includes('Title')))
  assert.ok(collect('marker').includes('#') && collect('marker').includes('-') && collect('marker').includes('1.'))
  assert.deepEqual(collect('fence'), ['```ts', '```'])
  assert.deepEqual(collect('code'), ['const value = "# not a heading **not strong**"'])
  assert.deepEqual(collect('code-inline'), ['`code`'])
  assert.deepEqual(collect('strong'), ['**strong**', '**text**'])
  assert.deepEqual(collect('emphasis'), ['*emphasis*'])
  assert.deepEqual(collect('strike'), ['~~gone~~'])
  assert.deepEqual(collect('link'), ['[link]'])
  assert.ok(collect('url').includes('(https://example.test)'))
  assert.ok(collect('url').includes('<https://auto.test>'))
  assert.ok(collect('marker').some((text) => text.startsWith('>')))
  assert.deepEqual(collect('hr'), ['---'])
  assert.ok(collect('directive').includes('tip[Note]'))
  assert.ok(collect('marker').includes(':::'))
  assert.ok(collect('marker').includes('[x]'))
})

test('fenced code suppresses markdown highlighting and snake_case is not emphasis', () => {
  const tokens = highlightMarkdown(sample)
  assert.equal(tokens.some((token) => token.kind === 'strong' && token.text.includes('not strong')), false)
  assert.equal(tokens.some((token) => token.kind === 'heading' && token.text.includes('not a heading')), false)
  assert.equal(tokens.some((token) => token.kind === 'emphasis' && token.text.includes('snake')), false)
  const plain = tokens.filter((token) => token.kind === null).map((token) => token.text).join('')
  assert.ok(plain.includes('snake_case_stays_plain'))
})

test('unclosed fences stay highlighted as code until the end', () => {
  const source = '```\n# inside\n**still code**\n'
  const tokens = highlightMarkdown(source)
  assert.equal(tokens.map((token) => token.text).join(''), source)
  assert.equal(tokens.some((token) => token.kind === 'heading' || token.kind === 'strong'), false)
  assert.deepEqual(tokens.filter((token) => token.kind === 'code').map((token) => token.text), ['# inside', '**still code**'])
})
