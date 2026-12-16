import assert from 'node:assert/strict'
import test from 'node:test'
import { safeCommentWebsite } from './safe-url.ts'

test('comment website links are restricted to unambiguous HTTPS URLs', () => {
  assert.equal(safeCommentWebsite('https://example.com/path?q=1'), 'https://example.com/path?q=1')
  for (const value of [
    'http://example.com',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://user:pass@example.com',
    '//example.com',
    '',
  ]) {
    assert.equal(safeCommentWebsite(value), '', value)
  }
})
