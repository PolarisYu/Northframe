import assert from 'node:assert/strict'
import test from 'node:test'
import { caretScrollDelta } from './caret-scroll.ts'

const bounds = { top: 100, bottom: 700, height: 600 }

test('caret already in view produces no scroll', () => {
  assert.equal(caretScrollDelta({ top: 300, bottom: 340 }, bounds), 0)
})

test('caret below the safe area scrolls down', () => {
  assert.equal(caretScrollDelta({ top: 680, bottom: 720 }, bounds), 32)
})

test('caret above the safe area scrolls up', () => {
  assert.equal(caretScrollDelta({ top: 60, bottom: 90 }, bounds), -52)
})

test('a block taller than the viewport aligns its top', () => {
  assert.equal(caretScrollDelta({ top: 1200, bottom: 2200 }, bounds), 1088)
})

test('custom margins are respected', () => {
  assert.equal(caretScrollDelta({ top: 688, bottom: 700 }, bounds, 24), 24)
})
