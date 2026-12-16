import assert from 'node:assert/strict'
import test from 'node:test'
import { safePreviewHtml } from './vditor-security.ts'

test('preview transform decodes entities and handles single-quoted or unquoted attributes', () => {
  const html = safePreviewHtml([
    '<a href="java&#x73;cript:alert(1)">encoded-double</a>',
    "<a href='java&#115;cript:alert(2)'>encoded-single</a>",
    '<a href=&#106;avascript:alert(3)>encoded-unquoted</a>',
    '<a href="java&#x09;script:alert(4)">tab-obfuscated</a>',
    '<img src=//evil.invalid/x.png onerror=alert(5)>',
    "<img src='https://evil.invalid/y.png' alt='single'>",
    '<img src="data:image/png;base64,AAAA" alt="data">',
    '<p style="background:url(https://evil.invalid/bg.png)">text</p>',
    '<script>window.__pwned = 1</script>',
    '<iframe src="https://evil.invalid/frame"></iframe>',
  ].join(''))
  assert.doesNotMatch(html, /evil\.invalid/)
  assert.doesNotMatch(html, /javascript:/i)
  assert.doesNotMatch(html, /<script\b/i)
  assert.doesNotMatch(html, /<iframe\b/i)
  assert.doesNotMatch(html, /\sonerror\s*=/i)
  assert.match(html, /href="#"/)
  assert.match(html, /src="data:image\/png;base64,AAAA"/)
})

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
