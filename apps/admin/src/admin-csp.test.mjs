import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('admin index meta CSP stays aligned with the strict admin policy', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const match = /http-equiv="Content-Security-Policy" content="([^"]+)"/i.exec(html)
  assert.ok(match?.[1], 'admin CSP meta tag is required')
  const policy = match[1]
  assert.match(policy, /default-src 'self'/)
  assert.match(policy, /script-src 'self'(?:;|$)/)
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/)
  assert.match(policy, /img-src 'self' data: blob:/)
  assert.match(policy, /media-src 'self' data: blob:/)
  assert.match(policy, /frame-src 'none'/)
  assert.match(policy, /object-src 'none'/)
  assert.match(policy, /style-src 'self' 'unsafe-inline'/)
  assert.doesNotMatch(policy, /img-src[^;]*https:/)
})
