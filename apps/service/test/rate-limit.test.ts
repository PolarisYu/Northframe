import assert from 'node:assert/strict'
import test from 'node:test'
import { BoundedRateLimiter } from '../src/rate-limit'

test('a full limiter fails closed for unrelated keys without evicting a blocked account', () => {
  let now = 1_000
  const limiter = new BoundedRateLimiter(2, () => now)

  assert.equal(limiter.consume('admin', 1, 1_000).allowed, true)
  assert.equal(limiter.consume('admin', 1, 1_000).allowed, false)
  assert.equal(limiter.consume('unrelated-a', 1, 1_000).allowed, true)
  assert.equal(limiter.consume('unrelated-b', 1, 1_000).allowed, false)
  assert.equal(limiter.consume('admin', 1, 1_000).allowed, false)

  // Expired entries are reclaimed before the closed-capacity decision.
  now += 1_001
  assert.equal(limiter.consume('new-key-after-expiry', 1, 1_000).allowed, true)
})
