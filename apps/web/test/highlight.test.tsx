import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdown } from '../components/markdown'
import { Markdown as LiteMarkdown } from '../../../packages/ui/src/markdown'

function render(source: string) {
  return renderToStaticMarkup(<Markdown>{source}</Markdown>)
}

test('highlights common languages inside fenced code blocks only', () => {
  const html = render([
    'Inline `const answer = 42` stays plain.',
    '',
    '```js',
    'const answer = 42',
    'console.log("answer", answer)',
    '```',
    '',
    '```python',
    'def greet(name):',
    '    return f"Hello, {name}"',
    '```',
  ].join('\n'))

  assert.match(html, /class="hljs language-js"/)
  assert.match(html, /hljs-keyword/)
  assert.match(html, /hljs-string/)
  assert.match(html, /class="hljs language-python"/)
  assert.doesNotMatch(html, /Inline <code class="hljs/)
})

test('supports the full grammar registry and automatic detection', () => {
  const html = render([
    '```dockerfile',
    'FROM node:24-alpine',
    'RUN npm ci',
    '```',
    '',
    '```',
    'const answer = 42',
    'console.log(answer)',
    '```',
  ].join('\n'))

  assert.match(html, /class="hljs language-dockerfile"/)
  assert.match(html, /hljs-keyword/)
  assert.match(html, /class="hljs language-[a-z0-9-]+"/)
})

test('the workbench subset keeps common highlighting without shipping every grammar', () => {
  const html = renderToStaticMarkup(
    <LiteMarkdown>{'```dockerfile\nFROM node:24-alpine\nRUN npm ci\n```'}</LiteMarkdown>,
  )
  assert.doesNotMatch(html, /hljs-keyword/)
  const common = renderToStaticMarkup(<LiteMarkdown>{'```js\nconst answer = 42\n```'}</LiteMarkdown>)
  assert.match(common, /hljs-keyword/)
})

test('renders inline and display math as KaTeX HTML', () => {
  const html = render('Inline $E = mc^2$.\n\n$$\n\\int_0^1 x^2 dx\n$$')
  assert.match(html, /class="katex"/)
  assert.match(html, /class="katex-html"/)
  assert.doesNotMatch(html, /\$E = mc\^2\$/)
  assert.match(html, /katex-display/)
})

test('mermaid blocks become a client-rendered diagram placeholder', () => {
  const html = render('```mermaid\ngraph TD\n  A --> B\n```')
  assert.match(html, /class="nf-mermaid"/)
  assert.match(html, /data-mermaid-state="loading"/)
  assert.match(html, /graph TD/)
  assert.doesNotMatch(html, /hljs/)
})

test('grammar functions never cross into a client gallery component', () => {
  let receivedKeys: string[] = []
  function GalleryProbe(props: Record<string, unknown>) {
    receivedKeys = Object.keys(props)
    return <div>Gallery</div>
  }
  const html = renderToStaticMarkup(
    <Markdown galleryComponent={GalleryProbe}>
      {':::gallery 测试\n![图](/demo/pixiv-109358771.webp)\n:::'}
    </Markdown>,
  )
  assert.match(html, /Gallery/)
  assert.equal(receivedKeys.includes('highlightLanguages'), false)
  assert.equal(receivedKeys.includes('languages'), false)
})

test('plain and unknown languages remain safe text without breaking the build', () => {
  const html = render([
    '```text',
    'const answer = 42',
    '```',
    '',
    '```not-a-real-language',
    'plain <text> remains text',
    '```',
  ].join('\n'))

  assert.doesNotMatch(html, /hljs-keyword/)
  assert.match(html, /const answer = 42/)
  assert.match(html, /plain &lt;text&gt; remains text/)
})

test('highlighted code cannot inject markup, attributes or executable content', () => {
  const html = render([
    '```html',
    '<img src="x" onerror="alert(1)">',
    '<script>alert("blocked")</script>',
    '```',
  ].join('\n'))

  assert.doesNotMatch(html, /<img|<script|onerror=/i)
  assert.match(html, /hljs-name">img/)
  assert.match(html, /hljs-name">script/)
  assert.doesNotMatch(html, /style=/)
})
