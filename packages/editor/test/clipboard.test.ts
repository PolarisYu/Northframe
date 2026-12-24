import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFilesFromTransfer } from '../src/clipboard'

function fakeImage(name: string, type = 'image/png') {
  return { name, type } as File
}

test('clipboard items with image files are preferred over an empty files list', () => {
  const pasted = fakeImage('image.png')
  const files = imageFilesFromTransfer({
    files: [],
    items: [
      { kind: 'string', type: 'text/html', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => pasted },
      { kind: 'file', type: 'application/pdf', getAsFile: () => fakeImage('doc.pdf', 'application/pdf') },
      { kind: 'file', type: 'image/jpeg', getAsFile: () => null },
    ],
  })
  assert.deepEqual(files, [pasted])
})

test('drag/drop style files are filtered to images when no items exist', () => {
  const png = fakeImage('a.png')
  const webp = fakeImage('b.webp', 'image/webp')
  const pdf = fakeImage('c.pdf', 'application/pdf')
  const files = imageFilesFromTransfer({ files: [png, pdf, webp] })
  assert.deepEqual(files, [png, webp])
})

test('empty, missing or non-image transfers yield no files', () => {
  assert.deepEqual(imageFilesFromTransfer(null), [])
  assert.deepEqual(imageFilesFromTransfer(undefined), [])
  assert.deepEqual(imageFilesFromTransfer({}), [])
  assert.deepEqual(imageFilesFromTransfer({ files: [], items: [{ kind: 'string', type: 'text/plain' }] }), [])
})
