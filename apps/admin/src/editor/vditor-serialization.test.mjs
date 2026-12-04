import assert from 'node:assert/strict'
import test from 'node:test'
import { normaliseVditorMarkdown } from './vditor-serialization.ts'

test('task list checkbox spacing is collapsed to one space and converges', () => {
  const once = normaliseVditorMarkdown('- [ ]  task\n- [x]   done\n- [X]  checked\n')
  assert.equal(once, '- [ ] task\n- [x] done\n- [x] checked\n')
  assert.equal(normaliseVditorMarkdown(once), once)
})

test('table delimiter rows are canonicalised without touching alignment colons', () => {
  assert.equal(
    normaliseVditorMarkdown('| a | b | c |\n| - | :- | -: |\n| 1 | 2 | 3 |\n'),
    '| a | b | c |\n| --- | :--- | ---: |\n| 1 | 2 | 3 |\n',
  )
})

test('frontmatter keeps a blank line before the body', () => {
  assert.equal(
    normaliseVditorMarkdown('---\ntitle: Test\n---\n# Heading\n'),
    '---\ntitle: Test\n---\n\n# Heading\n',
  )
})

test('code fences are never rewritten', () => {
  const source = [
    '```md',
    '- [ ]   keep me',
    '| - | - |',
    '```',
    '',
    '~~~',
    '- [X]  keep me too',
    '~~~',
    '',
  ].join('\n')
  assert.equal(normaliseVditorMarkdown(source), source)
})

test('hard line breaks and prose spacing are preserved', () => {
  const source = '第一行  \n第二行\n\n段落中的  多个空格保持不变。\n'
  assert.equal(normaliseVditorMarkdown(source), source)
})

test('whitespace-only lines are emptied for stable round-trips', () => {
  assert.equal(normaliseVditorMarkdown('a\n   \nb\n\t\n'), 'a\n\nb\n\n')
})

test('CRLF documents stay CRLF', () => {
  assert.equal(
    normaliseVditorMarkdown('- [ ]  task\r\n\r\n| a |\r\n| - |\r\n'),
    '- [ ] task\r\n\r\n| a |\r\n| --- |\r\n',
  )
})
