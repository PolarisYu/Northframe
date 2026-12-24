import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCommand } from '../src/commands'

test('wraps, replaces and unwraps inline emphasis selections', () => {
  const bold = applyCommand('hello world', 6, 11, 'bold')
  assert.deepEqual(bold, { value: 'hello **world**', selectionStart: 8, selectionEnd: 13 })
  const unwrapped = applyCommand(bold.value, bold.selectionStart, bold.selectionEnd, 'bold')
  assert.equal(unwrapped.value, 'hello world')
  const empty = applyCommand('hello', 5, 5, 'bold')
  assert.equal(empty.value, 'hello****')
  assert.equal(empty.selectionStart, 7)
  assert.equal(empty.selectionEnd, 7)
  const link = applyCommand('docs', 0, 4, 'link')
  assert.equal(link.value, '[docs](url)')
  assert.equal(link.value.slice(link.selectionStart, link.selectionEnd), 'url')
})

test('prefixes, toggles and autosizes block formatting over selected lines', () => {
  const heading = applyCommand('title\nsecond', 0, 5, 'heading2')
  assert.equal(heading.value, '## title\nsecond')
  const replaced = applyCommand('## title\n### second', 0, 18, 'heading1')
  assert.equal(replaced.value, '# title\n# second')
  const list = applyCommand('a\nb\nc', 0, 5, 'orderedList')
  assert.equal(list.value, '1. a\n2. b\n3. c')
  const task = applyCommand('a\nb', 0, 3, 'taskList')
  assert.equal(task.value, '- [ ] a\n- [ ] b')
  const quoted = applyCommand('a\nb', 0, 3, 'quote')
  assert.equal(quoted.value, '> a\n> b')
  const unquoted = applyCommand(quoted.value, quoted.selectionStart, quoted.selectionEnd, 'quote')
  assert.equal(unquoted.value, 'a\nb')
})

test('inserts code blocks, links and block-level templates with useful selections', () => {
  const code = applyCommand('', 0, 0, 'codeBlock')
  assert.equal(code.value, '```\n\n```')
  const table = applyCommand('Intro', 5, 5, 'table')
  assert.match(table.value, /Intro\n\n\| Column 1 \| Column 2 \|/)
  assert.equal(table.value.slice(table.selectionStart, table.selectionEnd), 'Column 1')
  const divider = applyCommand('a', 1, 1, 'divider')
  assert.equal(divider.value, 'a\n\n---')
  const image = applyCommand('', 0, 0, 'image')
  assert.equal(image.value, '![alt](url)')
  assert.equal(image.value.slice(image.selectionStart, image.selectionEnd), 'alt')
})
