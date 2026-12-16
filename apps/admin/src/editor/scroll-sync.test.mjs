import assert from 'node:assert/strict'
import test from 'node:test'
import { syncedScrollTop } from './scroll-sync.ts'

test('split preview scroll mapping follows proportional source progress', () => {
  assert.equal(syncedScrollTop(0, 1000, 200, 2000, 400), 0)
  assert.equal(syncedScrollTop(400, 1000, 200, 2000, 400), 800)
  assert.equal(syncedScrollTop(800, 1000, 200, 2000, 400), 1600)
  assert.equal(syncedScrollTop(200, 1000, 200, 600, 200), 100)
})

test('split preview scroll mapping clamps out-of-range values and handles no overflow', () => {
  assert.equal(syncedScrollTop(-50, 1000, 200, 1000, 200), 0)
  assert.equal(syncedScrollTop(5000, 1000, 200, 1000, 200), 800)
  assert.equal(syncedScrollTop(100, 200, 200, 1000, 200), 0)
  assert.equal(syncedScrollTop(100, 1000, 200, 300, 300), 0)
})
