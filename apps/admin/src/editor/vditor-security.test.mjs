import assert from 'node:assert/strict'
import test from 'node:test'
import { safePreviewHtml } from './vditor-security.ts'

test('Vditor preview strips remote image sources while retaining local and data images', () => {
  const html = [
    '<p>Safe</p>',
    '<img src="https://tracker.invalid/pixel.png" alt="remote">',
    '<img src="//tracker.invalid/protocol-relative.png" alt="protocol-relative">',
    '<img src="/media/local.webp" alt="local">',
    '<img src="data:image/png;base64,AAAA" alt="data">',
  ].join('')

  const transformed = safePreviewHtml(html)
  assert.match(transformed, /src="" alt="remote"/)
  assert.match(transformed, /src="" alt="protocol-relative"/)
  assert.match(transformed, /src="\/media\/local.webp"/)
  assert.match(transformed, /src="data:image\/png;base64,AAAA"/)
  assert.doesNotMatch(transformed, /tracker\.invalid/)
})
