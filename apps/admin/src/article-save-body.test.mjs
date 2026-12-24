import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { encodeArticleSaveBody } from './article-save-body.ts'

test('small article saves remain plain JSON', async () => {
  const content = '---\ntitle: Small\n---\n\nShort body.'
  const encoded = await encodeArticleSaveBody(content)
  assert.equal(encoded.contentEncoding, null)
  assert.equal(typeof encoded.body, 'string')
  assert.deepEqual(JSON.parse(encoded.body), { content })
})

test('large article saves are gzip-compressed and round-trip exactly', async () => {
  const content = '---\ntitle: Long\n---\n\n' + '长文内容与代码片段 🚀\n'.repeat(4000)
  const encoded = await encodeArticleSaveBody(content)
  assert.equal(encoded.contentEncoding, 'gzip')
  assert.ok(encoded.body instanceof ArrayBuffer)
  assert.ok(encoded.body.byteLength < new TextEncoder().encode(content).byteLength / 4)
  const decoded = JSON.parse(gunzipSync(Buffer.from(encoded.body)).toString('utf8'))
  assert.deepEqual(decoded, { content })
})
