import assert from 'node:assert/strict'
import test from 'node:test'
import {
  appendBlockText,
  blockBeforeIndex,
  countLines,
  deleteBlockText,
  detectEol,
  lineAtOffset,
  normalizeEol,
  parseBlocks,
  replaceRange,
  restoreEol,
  updateBlockText,
} from '../src/document'

test('normalizes and restores line endings without changing content', () => {
  const crlf = 'a\r\nb\r\n'
  assert.equal(detectEol(crlf), '\r\n')
  assert.equal(normalizeEol(crlf), 'a\nb\n')
  assert.equal(restoreEol('a\nb\n', '\r\n'), 'a\r\nb\r\n')
  assert.equal(countLines('a\nb\n'), 3)
  assert.equal(lineAtOffset('a\nb\nc', 3), 2)
  assert.equal(replaceRange('abcdef', 1, 3, 'X'), 'aXdef')
})

test('scans block kinds with exact source offsets', () => {
  const source = [
    '# Title',
    '',
    'First paragraph line',
    'second line.',
    '',
    '```ts title="x"',
    'const a = 1',
    '# not a heading',
    '```',
    '',
    ':::gallery Trip',
    '![A](/a.webp "Caption")',
    '',
    ':::',
    '',
    '- one',
    '  - nested',
    '- two',
    '',
    '> quoted',
    '> text',
    '',
    '| A | B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '$$',
    'x^2',
    '$$',
    '',
    '---',
    '',
    'Setext',
    '======',
  ].join('\n')
  const blocks = parseBlocks(source)
  assert.deepEqual(blocks.map((block) => block.kind), [
    'heading', 'paragraph', 'code', 'directive', 'list', 'quote', 'table', 'math', 'hr', 'heading',
  ])
  assert.equal(blocks[0]!.headingLevel, 1)
  assert.equal(blocks[2]!.language, 'ts')
  assert.equal(blocks[2]!.text.includes('# not a heading'), true)
  assert.equal(blocks[3]!.directiveName, 'gallery')
  assert.equal(blocks[3]!.lineStart, 11)
  assert.equal(blocks[3]!.lineEnd, 14)
  assert.equal(blocks[8]!.kind, 'hr')
  assert.equal(blocks[9]!.headingLevel, 1)
  // Offsets never drift from the original blocks and preserve untouched gaps.
  for (const block of blocks) {
    assert.equal(source.slice(block.start, block.end), block.text)
    assert.ok(block.end <= source.length)
  }
  assert.equal(blocks.reduce((sum, block) => sum + block.text.length, 0) < source.length, true)
})

test('updating and deleting a block keeps unrelated whitespace intact', () => {
  const source = 'Intro\n\n```md\nold\n```\n\nOutro\n'
  const blocks = parseBlocks(source)
  const code = blocks[1]!
  assert.equal(code.kind, 'code')
  const updated = updateBlockText(source, code, '```md\nnew\n```')
  assert.equal(updated, 'Intro\n\n```md\nnew\n```\n\nOutro\n')
  const nextBlocks = parseBlocks(updated)
  assert.equal(nextBlocks[1]!.text, '```md\nnew\n```')

  const removed = deleteBlockText(updated, nextBlocks[1]!)
  assert.equal(removed, 'Intro\n\nOutro\n')
  assert.equal(parseBlocks(removed).length, 2)
  assert.equal(appendBlockText('Intro\n', 'More'), 'Intro\n\nMore')
  assert.equal(appendBlockText('', 'First'), 'First')
})

test('an empty synthetic block returns focus to the block immediately before it', () => {
  const source = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.'
  const blocks = parseBlocks(source)
  // Splitting "Second paragraph." at its end inserts an empty block at index 2.
  const insertionPosition = blocks[1]!.end
  const insertionIndex = blocks.filter((block) => block.start < insertionPosition).length
  assert.equal(insertionIndex, 2)
  assert.equal(blockBeforeIndex(blocks, insertionIndex)?.text, 'Second paragraph.')
  assert.equal(blockBeforeIndex(blocks, 0), undefined)
  assert.equal(blockBeforeIndex(blocks, blocks.length + 1), undefined)
})

test('handles unclosed fences and directives without losing content', () => {
  const unclosedFence = '```\ncode\nmore'
  const fenceBlocks = parseBlocks(unclosedFence)
  assert.equal(fenceBlocks.length, 1)
  assert.equal(fenceBlocks[0]!.kind, 'code')
  assert.equal(fenceBlocks[0]!.text, unclosedFence)

  const unclosedDirective = ':::warning note\ncontent\nstill content'
  const directiveBlocks = parseBlocks(unclosedDirective)
  assert.equal(directiveBlocks.length, 1)
  assert.equal(directiveBlocks[0]!.kind, 'directive')
  assert.equal(directiveBlocks[0]!.directiveName, 'warning')
})

test('recognizes tilde fences and nested directive blocks', () => {
  const source = [
    '~~~~',
    '```',
    '~~~',
    '~~~~',
    '',
    ':::details Outer',
    ':::note Inner',
    'text',
    ':::',
    ':::',
  ].join('\n')
  const blocks = parseBlocks(source)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0]!.kind, 'code')
  assert.equal(blocks[1]!.kind, 'directive')
  assert.equal(blocks[1]!.directiveName, 'details')
  assert.equal(blocks[1]!.lineEnd, 10)
})
