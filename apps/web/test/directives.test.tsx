import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseDirectives, parseGallery, isSafeImageSource } from '../../../packages/ui/src/directives'
import { Markdown } from '../components/markdown'

function render(source: string) {
  return renderToStaticMarkup(<Markdown>{source}</Markdown>)
}

test('parses allowlisted containers, titles and variants', () => {
  const segments = parseDirectives([
    'Intro paragraph.',
    '',
    ':::tip',
    'Tip body.',
    ':::',
    '',
    '::: WARNING 注意安全',
    'Warning body.',
    ':::',
    '',
    ':::details 更多',
    'Hidden body.',
    ':::',
    '',
    'Tail paragraph.',
  ].join('\n'))

  const directives = segments.filter((segment) => segment.kind === 'directive')
  assert.equal(directives.length, 3)
  const [tip, warning, details] = directives
  if (tip?.kind !== 'directive' || warning?.kind !== 'directive' || details?.kind !== 'directive') {
    throw new Error('expected three directives')
  }
  assert.equal(tip.name, 'tip')
  assert.equal(tip.content.trim(), 'Tip body.')
  assert.equal(warning.name, 'warning')
  assert.equal(warning.title, '注意安全')
  assert.equal(details.name, 'details')
  assert.equal(details.title, '更多')
})

test('unknown, unclosed and fenced markers stay literal Markdown', () => {
  const unknown = parseDirectives(':::wild\nbody\n:::')
  assert.equal(unknown.length, 1)
  assert.equal(unknown[0]?.kind, 'markdown')
  assert.match(unknown[0]?.kind === 'markdown' ? unknown[0].content : '', /:::wild/)

  const unclosed = parseDirectives(':::tip\nnever closed\n\nstill text')
  assert.equal(unclosed.every((segment) => segment.kind === 'markdown'), true)

  const fenced = parseDirectives(['```md', ':::tip', 'not a directive', ':::', '```', '', ':::note', 'real', ':::'].join('\n'))
  assert.equal(fenced[0]?.kind, 'markdown')
  assert.match(fenced[0]?.kind === 'markdown' ? fenced[0].content : '', /:::tip\nnot a directive/)
  assert.equal(fenced[1]?.kind, 'directive')

  // CRLF input is normalised before parsing.
  const crlf = parseDirectives(':::note\r\nbody\r\n:::')
  assert.equal(crlf[0]?.kind, 'directive')
})

test('gallery parsing accepts only safe image sources and uses captions', () => {
  const items = parseGallery([
    '![山谷](/media/ab/cd/full.webp "清晨的山谷")',
    '![城市](https://example.com/city.webp)',
    '![危险](javascript:alert(1))',
    '![协议相对](//evil.invalid/x.webp)',
    '',
    '*补充说明*',
  ].join('\n'))

  assert.equal(items.length, 2)
  assert.equal(items[0]?.src, '/media/ab/cd/full.webp')
  assert.equal(items[0]?.caption, '清晨的山谷')
  assert.equal(items[1]?.src, 'https://example.com/city.webp')
  assert.equal(items[1]?.caption, '补充说明')

  assert.equal(isSafeImageSource('/private-media/aa/bb/x.webp'), true)
  assert.equal(isSafeImageSource('//evil.invalid/x.webp'), false)
  assert.equal(isSafeImageSource('javascript:alert(1)'), false)
  assert.equal(isSafeImageSource('data:image/png;base64,AAAA'), false)
})

test('callouts render with variant classes and sanitized inner content', () => {
  const html = render([
    ':::tip 提示标题',
    '内容含 **粗体** 与 <script>window.__pwned = 1</script>',
    ':::',
  ].join('\n'))

  assert.match(html, /class="nf-callout nf-callout--tip"/)
  assert.match(html, /提示标题/)
  assert.match(html, /<strong>粗体<\/strong>/)
  assert.doesNotMatch(html, /<script/)
  assert.doesNotMatch(html, /__pwned/)
})

test('directive titles are rendered as text, never HTML', () => {
  const html = render(':::note <img src=x onerror=alert(1)>\nbody\n:::')
  assert.doesNotMatch(html, /<img/i)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('details blocks collapse content and keep the body sanitized', () => {
  const html = render(':::details 展开\n<iframe src="https://evil.invalid"></iframe>\n:::')
  assert.match(html, /<details class="nf-details">/)
  assert.match(html, /<summary>展开<\/summary>/)
  assert.doesNotMatch(html, /<iframe/)
})

test('galleries render a grid and drop unsafe sources', () => {
  const html = render([
    ':::gallery 旅途',
    '![山谷](/media/ab/cd/a.webp "清晨")',
    '![外链](https://example.com/b.webp)',
    '![坏图](//evil.invalid/c.webp)',
    ':::',
  ].join('\n'))

  assert.match(html, /class="nf-gallery"/)
  assert.match(html, /nf-gallery-grid/)
  assert.match(html, /src="\/media\/ab\/cd\/a.webp"/)
  assert.match(html, /清晨/)
  assert.match(html, /src="https:\/\/example\.com\/b\.webp"/)
  assert.doesNotMatch(html, /evil\.invalid/)
})

test('empty galleries fall back to literal Markdown instead of dropping content', () => {
  const html = render(':::gallery\n没有图片的说明\n:::')
  assert.match(html, /nf-gallery--empty/)
  assert.match(html, /没有图片的说明/)
})

test('directives inside fenced code render as code, not callouts', () => {
  const html = render(['```md', ':::tip', 'literal', ':::', '```'].join('\n'))
  assert.doesNotMatch(html, /nf-callout/)
  assert.match(html, /:::tip/)
})

test('a fence with trailing info text does not close the code block', () => {
  const source = [
    '```md',
    ':::tip',
    'still code',
    '```not-a-close',
    ':::',
    '```',
    '',
    ':::note',
    'real directive',
    ':::',
  ].join('\n')
  const segments = parseDirectives(source)
  assert.equal(segments[0]?.kind, 'markdown')
  assert.match(segments[0]?.kind === 'markdown' ? segments[0].content : '', /:::tip/)
  assert.equal(segments[1]?.kind, 'directive')
  const html = render(source)
  assert.doesNotMatch(html, /nf-callout--tip/)
  assert.match(html, /nf-callout--note/)
})
