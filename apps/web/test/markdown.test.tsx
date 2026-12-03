import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdown } from '../components/markdown'

function render(source: string) {
  return renderToStaticMarkup(<Markdown>{source}</Markdown>)
}

test('removes executable raw HTML, event handlers, dangerous URLs, and embedded documents', () => {
  const html = render(`
Safe **Markdown**.

<script>alert('script')</script>
<img src="x" onerror="alert('event')">
<a href="javascript:alert('url')">bad link</a>
<iframe src="https://attacker.invalid"></iframe>
<object data="https://attacker.invalid"></object>
<div class="legacy-note" style="position:fixed;inset:0" onclick="alert('click')">legacy</div>
`)

  assert.doesNotMatch(html, /<script|onerror|onclick|javascript:|<iframe|<object|style=/i)
  assert.match(html, /Safe <strong>Markdown<\/strong>/)
  assert.match(html, /class="legacy-note"/)
  assert.match(html, /legacy<\/div>/)
})

test('allows safe relative images and adds safe external-link metadata', () => {
  const html = render(`![Diagram](/media/diagram.webp)\n\n[Source](https://example.com)`)
  assert.match(html, /src="\/media\/diagram.webp"/)
  assert.match(html, /loading="lazy"/)
  assert.match(html, /target="_blank"/)
  assert.match(html, /rel="noopener noreferrer nofollow"/)
})
