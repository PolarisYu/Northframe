import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { safePreviewHtml } from './vditor-security.ts'

const require = createRequire(import.meta.url)
const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../../')
let luteEntry
try {
  luteEntry = require.resolve('vditor/dist/js/lute/lute.min.js')
} catch {
  luteEntry = path.join(repoRoot, 'node_modules/vditor/dist/js/lute/lute.min.js')
}
require(luteEntry)
const Lute = globalThis.Lute

function createLute() {
  const lute = Lute.New()
  lute.SetSanitize(true)
  lute.SetCallout(true)
  lute.SetHeadingID(true)
  lute.SetInlineMath(true)
  lute.SetFootnotes(true)
  lute.SetGFMAutoLink(false)
  lute.SetAutoSpace(false)
  lute.SetFixTermTypo(false)
  lute.SetChineseParagraphBeginningSpace(false)
  lute.SetRenderListStyle(false)
  return lute
}

const fence = '`'.repeat(3)
const hostile = [
  '<script>window.__pwned = 1</script>',
  '',
  '<img src="https://tracker.invalid/x.png" onerror="window.__pwned = 2">',
  '',
  '<svg onload="window.__pwned = 3"></svg>',
  '',
  '<iframe src="javascript:window.__pwned = 4"></iframe>',
  '',
  '<a href="javascript:window.__pwned = 5">click</a>',
  '',
  '[markdown link](javascript:window.__pwned = 6)',
  '',
  '![markdown image](javascript:window.__pwned = 7)',
  '',
  '<details open ontoggle="window.__pwned = 8">x</details>',
  '',
  fence + 'mermaid',
  'graph LR',
  '  A[Safe] --> B[Render]',
  fence,
  '',
  '[normal](https://example.com)',
  '',
].join('\n')

test('IR DOM never becomes executable markup', () => {
  const ir = safePreviewHtml(createLute().Md2VditorIRDOM(hostile))
  assert.doesNotMatch(ir, /<script\b/i)
  assert.doesNotMatch(ir, /<iframe\b/i)
  // Escaped source markers legitimately show the text "onerror="; only real tag
  // attributes are a security concern.
  assert.doesNotMatch(ir, /<[a-z][^>]*\son[a-z]+\s*=/i)
  assert.doesNotMatch(ir, /=\s*["']\s*javascript:/i)
  assert.match(ir, /&lt;script&gt;/)
  assert.match(ir, /graph LR/)
})

test('sanitized preview HTML has no active or remote-loading elements', () => {
  const html = safePreviewHtml(createLute().Md2HTML(hostile))
  assert.doesNotMatch(html, /<script\b/i)
  assert.doesNotMatch(html, /<iframe\b/i)
  assert.doesNotMatch(html, /<object\b/i)
  assert.doesNotMatch(html, /<embed\b/i)
  assert.doesNotMatch(html, /<link\b/i)
  assert.doesNotMatch(html, /<video\b/i)
  assert.doesNotMatch(html, /<audio\b/i)
  assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i)
  // Invalid Markdown such as `[x](javascript:...)` remains literal inert text.
  assert.doesNotMatch(html, /=\s*["']\s*javascript:/i)
  assert.match(html, /example\.com/)
})

test('preview image transform cannot reintroduce a remote source', () => {
  const html = safePreviewHtml(
    '<img src="https://tracker.invalid/x.png"><img src="/media/ok.webp"><img src="/ok.webp" srcset="https://tracker.invalid/2x.webp 2x">',
  )
  assert.doesNotMatch(html, /tracker\.invalid/)
  assert.match(html, /src="\/media\/ok\.webp"/)
  assert.doesNotMatch(html, /srcset=/i)
})

test('preview transform removes remote-loading and navigational vectors', () => {
  const html = safePreviewHtml([
    '<iframe src="https://evil.invalid/"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<object data="https://evil.invalid/x"></object>',
    '<embed src="https://evil.invalid/x">',
    '<link rel="stylesheet" href="https://evil.invalid/x.css">',
    '<meta http-equiv="refresh" content="0;url=https://evil.invalid/">',
    '<video src="https://evil.invalid/x.mp4"></video>',
    '<svg><image href="https://evil.invalid/x.png"></image></svg>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="https://example.com">ok</a>',
    '<table background="https://evil.invalid/x.png"></table>',
  ].join(''))
  assert.doesNotMatch(html, /<(?:iframe|object|embed|link|meta|video|svg)\b/i)
  assert.doesNotMatch(html, /javascript:/i)
  assert.doesNotMatch(html, /srcdoc=/i)
  assert.doesNotMatch(html, /background=/i)
  assert.match(html, /href="https:\/\/example\.com"/)
})
