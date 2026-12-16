import assert from 'node:assert/strict'
import test from 'node:test'
import { BoundedRateLimiter } from '../src/rate-limit'

test('a full limiter evicts LRU attacker keys instead of failing closed globally', () => {
  let now = 1_000
  const limiter = new BoundedRateLimiter(2, () => now)

  assert.equal(limiter.consume('attacker-a', 1, 1_000).allowed, true)
  assert.equal(limiter.consume('attacker-b', 1, 1_000).allowed, true)
  // A new key evicts the least-recently-used attacker key rather than denying
  // unrelated traffic once the bounded table is full.
  assert.equal(limiter.consume('legitimate', 1, 1_000).allowed, true)
  assert.equal(limiter.consume('legitimate', 1, 1_000).allowed, false)

  // Expired entries are reclaimed before the bounded eviction path.
  now += 1_001
  assert.equal(limiter.consume('new-key-after-expiry', 1, 1_000).allowed, true)
})

test('pinned global buckets cannot be evicted by attacker-chosen keys', () => {
  let now = 1_000
  const limiter = new BoundedRateLimiter(3, () => now)

  assert.equal(limiter.consume('login-global:admin', 2, 60_000, { pinned: true }).allowed, true)
  assert.equal(limiter.consume('login-global:admin', 2, 60_000, { pinned: true }).allowed, true)
  assert.equal(limiter.consume('login-global:admin', 2, 60_000, { pinned: true }).allowed, false)

  for (let index = 0; index < 50; index += 1) {
    assert.equal(limiter.consume(`attacker-${index}`, 1, 60_000).allowed, true)
  }
  // Filling the table with attacker keys must not reset or evict the pinned
  // global bucket.
  assert.equal(limiter.consume('login-global:admin', 2, 60_000, { pinned: true }).allowed, false)
  assert.equal(limiter.consume('fresh-legitimate-key', 1, 60_000).allowed, true)
})
