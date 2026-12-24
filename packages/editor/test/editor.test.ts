import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Editor, type EditorAdapter } from '../src/index'

const adapter: EditorAdapter = {
  id: 'test-blog',
  renderMarkdown: (markdown) => createElement('div', { className: 'test-markdown' }, markdown),
  labels: { addBlock: 'Add a block', editBlock: 'Edit block' },
}

test('source mode renders the line gutter, textarea and toolbar', () => {
  const html = renderToStaticMarkup(createElement(Editor, {
    value: 'one\ntwo\nthree',
    onChange: () => undefined,
    adapter,
    mode: 'source',
  }))
  assert.match(html, /nfe-mode-source/)
  assert.match(html, /nfe-source-input/)
  assert.match(html, /nfe-toolbar/)
  assert.equal((html.match(/<span>\d+<\/span>/g) ?? []).length, 3)
})

test('source mode renders a lossless Markdown syntax highlight layer', () => {
  const markdown = '# Title\n\nUse `code`, **bold**, *em*, ~~gone~~ and [link](https://example.test).\n\n```js\nconst x = 1\n```\n\n> quote\n- item\n'
  const html = renderToStaticMarkup(createElement(Editor, {
    value: markdown,
    onChange: () => undefined,
    adapter,
    mode: 'source',
  }))
  assert.match(html, /nfe-source-highlight/)
  assert.match(html, /nfe-source-highlight-content/)
  assert.match(html, /nfe-tok-heading/)
  assert.match(html, /nfe-tok-code-inline/)
  assert.match(html, /nfe-tok-strong/)
  assert.match(html, /nfe-tok-emphasis/)
  assert.match(html, /nfe-tok-strike/)
  assert.match(html, /nfe-tok-link/)
  assert.match(html, /nfe-tok-url/)
  assert.match(html, /nfe-tok-fence/)
  assert.match(html, /nfe-tok-code/)
  assert.match(html, /nfe-tok-marker/)
  assert.match(html, /class="nfe-source-input"/)
})

test('split mode renders source and anchored preview blocks', () => {
  const html = renderToStaticMarkup(createElement(Editor, {
    value: '# Title\n\nParagraph\n\n:::tip\nnote\n:::',
    onChange: () => undefined,
    adapter,
    mode: 'split',
  }))
  assert.match(html, /nfe-split/)
  assert.match(html, /nfe-split-preview/)
  assert.match(html, /data-editor-anchor="block-1"/)
  assert.match(html, /data-editor-anchor-start="3"/)
  assert.match(html, /data-editor-block-kind="directive"/)
  assert.match(html, /test-markdown/)
})

test('instant mode and custom template previews receive anchored helpers', () => {
  const templateAdapter: EditorAdapter = {
    ...adapter,
    renderPreview: (context) => createElement(
      'article',
      { 'data-template': 'true' },
      createElement('header', null, 'Template header'),
      context.renderBlockList(),
    ),
  }
  const instant = renderToStaticMarkup(createElement(Editor, {
    value: 'Hello',
    onChange: () => undefined,
    adapter: templateAdapter,
  }))
  assert.match(instant, /nfe-mode-instant/)
  assert.match(instant, /data-template="true"/)
  assert.match(instant, /Template header/)
  assert.match(instant, /Add a block/)

  const preview = renderToStaticMarkup(createElement(Editor, {
    value: 'Hello',
    onChange: () => undefined,
    adapter: templateAdapter,
    mode: 'preview',
  }))
  assert.match(preview, /nfe-mode-preview/)
  assert.doesNotMatch(preview, /nfe-toolbar/)
})
