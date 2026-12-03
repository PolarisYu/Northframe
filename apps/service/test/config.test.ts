import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../src/config'

test('rejects blanket trust-proxy and non-HTTPS production origins', () => {
  assert.throws(() => loadConfig({ NORTHFRAME_TRUST_PROXY: 'true' }))
  assert.throws(() => loadConfig({ NODE_ENV: 'production', NORTHFRAME_PUBLIC_ORIGIN: 'http://example.com' }))
  const config = loadConfig({ NORTHFRAME_TRUST_PROXY: '192.0.2.10,2001:db8::1' })
  assert.deepEqual(config.trustProxy, ['192.0.2.10', '2001:db8::1'])
})

test('prevents SQLite state from being placed inside the public static root', () => {
  assert.throws(() => loadConfig({
    NORTHFRAME_WEB_OUTPUT_ROOT: '/tmp/northframe-public',
    NORTHFRAME_STORAGE_ROOT: '/tmp/northframe-public/private/northframe.db',
  }))
})

test('rejects origins containing embedded credentials', () => {
  assert.throws(() => loadConfig({ NORTHFRAME_PUBLIC_ORIGIN: 'https://user:password@example.com' }))
})
