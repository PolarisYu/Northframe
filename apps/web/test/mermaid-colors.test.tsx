import test from 'node:test'
import assert from 'node:assert/strict'
import {
  composite,
  labelColorFor,
  needsRecolor,
  parseColor,
  relativeLuminance,
} from '@northframe/ui/mermaid-colors'

test('parses rgb and rgba, including alpha', () => {
  assert.deepEqual(parseColor('rgb(255, 249, 196)'), [255, 249, 196, 1])
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0)'), [0, 0, 0, 0])
  assert.deepEqual(parseColor('rgba(249, 215, 126, 0.33)'), [249, 215, 126, 0.33])
  assert.equal(parseColor('transparent'), null)
})

test('composites translucent fills over the surface', () => {
  assert.deepEqual(composite([0, 0, 0, 0], [23, 23, 23]), [23, 23, 23])
  assert.deepEqual(composite([255, 255, 255, 0.5], [0, 0, 0]), [127.5, 127.5, 127.5])
  assert.deepEqual(composite([249, 215, 126, 1], [23, 23, 23]), [249, 215, 126])
})

test('picks a readable label colour for light and dark fills', () => {
  assert.equal(labelColorFor([232, 234, 246]), '#14161a')
  assert.equal(labelColorFor([23, 23, 23]), '#f3f3f0')
  assert.ok(relativeLuminance([255, 255, 255]) > relativeLuminance([23, 23, 23]))
})

test('keeps author colours that already read, replaces the rest', () => {
  assert.equal(needsRecolor([232, 234, 246], 'rgb(204, 204, 204)'), true)
  assert.equal(needsRecolor([232, 234, 246], 'rgb(20, 22, 26)'), false)
  assert.equal(needsRecolor([23, 23, 23], 'rgba(0, 0, 0, 0)'), true)
  assert.equal(needsRecolor([23, 23, 23], 'rgb(243, 243, 240)'), false)
})
