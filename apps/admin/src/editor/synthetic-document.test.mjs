import assert from 'node:assert/strict'
import test from 'node:test'
import { generateSyntheticLongDocument } from './synthetic-document.ts'

test('long-document generation is deterministic and explicitly synthetic', () => {
  const first = generateSyntheticLongDocument(4)
  const second = generateSyntheticLongDocument(4)

  assert.equal(first, second)
  assert.match(first, /Synthetic long-document performance fixture/)
  assert.match(first, /not user content/)
  assert.match(first, /中文 IME/)
  assert.equal((first.match(/^## \d{3}/gm) ?? []).length, 4)
  assert.ok(first.length > 2_000)
})

test('generator bounds work for performance tests', () => {
  assert.equal((generateSyntheticLongDocument(0).match(/^## \d{3}/gm) ?? []).length, 1)
  assert.equal((generateSyntheticLongDocument(500).match(/^## \d{3}/gm) ?? []).length, 200)
  assert.equal((generateSyntheticLongDocument(2.9).match(/^## \d{3}/gm) ?? []).length, 2)
})
