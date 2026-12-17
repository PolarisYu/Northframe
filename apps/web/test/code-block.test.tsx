import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdown } from '../components/markdown'
import { codeLanguageMeta, parseCodeFenceInfo } from '../../../packages/ui/src/code-meta'
import { codeBlockShouldCollapse } from '../../../packages/ui/src/code-block'
import { LANGUAGE_ICONS, codeLanguageIcon } from '../../../packages/ui/src/language-icons'

function render(source: string) {
  return renderToStaticMarkup(<Markdown>{source}</Markdown>)
}

test('code blocks render a borderless language SVG logo, language name and copy control', () => {
  const html = render('```ts\nconst answer = 42\n```')

  assert.match(html, /class="nf-code-block"/)
  assert.match(html, /data-language="typescript"/)
  assert.match(html, /class="nf-code-logo"[^>]*><svg[^>]*viewBox="0 0 16 16"/)
  assert.match(html, /nf-code-logo-svg[\s\S]*?#0288d1/)
  assert.doesNotMatch(html, /style=/)
  assert.match(html, /class="nf-code-title"[^>]*>TypeScript<\/span>/)
  assert.match(html, /class="nf-code-copy"/)
  assert.match(html, /aria-label="复制代码"/)
  assert.match(html, /hljs-keyword/)
  assert.doesNotMatch(html, /nf-code-toggle/)
  assert.doesNotMatch(html, /is-collapsed/)
  assert.match(html, /data-enhanced="false"/)
  assert.match(html, /data-can-collapse="false"/)
  assert.match(html, /data-animated="false"/)
  assert.match(html, /data-collapsed="false"/)
})

test('filename annotations appear after the language logo without breaking highlighting', () => {
  const cases = [
    { fence: 'ts title="src/app.ts"', filename: 'src/app.ts' },
    { fence: 'ts filename=deploy.sh', filename: 'deploy.sh' },
    { fence: 'ts src/app.ts', filename: 'src/app.ts' },
    { fence: 'ts:src/app.ts', filename: 'src/app.ts' },
    { fence: 'ts Dockerfile', filename: 'Dockerfile' },
  ]

  for (const { fence, filename } of cases) {
    const html = render([`\`\`\`${fence}`, 'const answer = 42', '```'].join('\n'))
    assert.match(html, /class="hljs language-ts"/, fence)
    assert.match(html, /hljs-keyword/, fence)
    assert.match(
      html,
      new RegExp(`nf-code-logo[\\s\\S]*nf-code-title[^>]*>${filename.replaceAll('.', '\\.')}<`),
      fence,
    )
    assert.doesNotMatch(html, /title="src\/app\.ts"[^>]*>TypeScript/, fence)
    assert.match(html, /aria-label="复制 [^"]+ 代码"/, fence)
  }
})

test('long code blocks preserve complete static content until client enhancement collapses them', () => {
  const lines = Array.from({ length: 30 }, (_, index) => `const line${index} = ${index}`)
  const html = render(['```ts', ...lines, '```'].join('\n'))

  // Static/no-JS output must never hide code behind a control that requires JS.
  assert.match(html, /data-collapsed="false"/)
  assert.doesNotMatch(html, /is-collapsed/)
  assert.doesNotMatch(html, /nf-code-toggle/)
  assert.match(html, /line29 = <span class="hljs-number">29<\/span>/)
})

test('code metadata cannot inject markup or executable attributes', () => {
  const html = render([
    '```ts title="<img src=x onerror=alert(1)>"',
    'const safe = true',
    '```',
    '',
    '```<script>alert(2)</script>',
    'plain',
    '```',
  ].join('\n'))

  assert.doesNotMatch(html, /<img|<script|onerror="alert/i)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(html, /plain/)
  assert.doesNotMatch(html, /language-&lt;script/)
})

test('code fence metadata parser accepts documented annotations and rejects control characters', () => {
  assert.deepEqual(parseCodeFenceInfo('ts', 'title="src/app.ts"'), { language: 'ts', filename: 'src/app.ts' })
  assert.deepEqual(parseCodeFenceInfo('ts', 'filename=deploy.sh'), { language: 'ts', filename: 'deploy.sh' })
  assert.deepEqual(parseCodeFenceInfo('ts', 'src/app.ts'), { language: 'ts', filename: 'src/app.ts' })
  assert.deepEqual(parseCodeFenceInfo('ts:src/app.ts', ''), { language: 'ts', filename: 'src/app.ts' })
  assert.deepEqual(parseCodeFenceInfo('ts', 'Dockerfile'), { language: 'ts', filename: 'Dockerfile' })
  assert.deepEqual(parseCodeFenceInfo('title="config.yml"', ''), { language: '', filename: 'config.yml' })
  assert.deepEqual(parseCodeFenceInfo(undefined, undefined), { language: '', filename: '' })
  assert.deepEqual(parseCodeFenceInfo('ts', 'title="bad\ntitle"'), { language: 'ts', filename: '' })
})

test('collapse threshold only hides clearly tall code blocks', () => {
  assert.equal(codeBlockShouldCollapse(0), false)
  assert.equal(codeBlockShouldCollapse(420), false)
  assert.equal(codeBlockShouldCollapse(421), true)
})

test('code block horizontal scroller never traps vertical wheel events', () => {
  const css = readFileSync(path.resolve('..', '..', 'packages', 'ui', 'src', 'components.css'), 'utf8')
  const bodyRule = /\.prose \.nf-code-block \.nf-code-body\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
  assert.match(bodyRule, /overflow:\s*auto/)
  assert.doesNotMatch(bodyRule, /overscroll-behavior\s*:/)
})

test('language metadata maps aliases and keeps unknown languages safe', () => {
  assert.deepEqual(codeLanguageMeta('bash'), { id: 'shell', label: 'Shell' })
  assert.deepEqual(codeLanguageMeta('c++'), { id: 'cpp', label: 'C++' })
  assert.deepEqual(codeLanguageMeta('not-a-language'), { id: 'not-a-language', label: 'not-a-language' })
  assert.deepEqual(codeLanguageMeta(''), { id: 'text', label: 'Text' })
  assert.deepEqual(codeLanguageMeta('plaintext'), { id: 'text', label: 'Text' })
})

test('language logos are local borderless SVGs with a monochrome fallback', () => {
  assert.equal(Object.keys(LANGUAGE_ICONS).length, 38)

  for (const [id, icon] of Object.entries(LANGUAGE_ICONS)) {
    assert.match(id, /^[a-z0-9-]+$/)
    assert.match(icon.viewBox, /^[0-9. -]+$/)
    assert.ok(icon.body.length > 20 && icon.body.length < 5000, id)
    assert.doesNotMatch(icon.body, /<script|\son\w+\s*=|javascript:|<foreignObject|<iframe|<style|<image/i, id)
    assert.doesNotMatch(icon.body, /\bid="a"/, id)
  }

  assert.match(codeLanguageIcon('typescript').body, /#0288d1/)
  assert.deepEqual(codeLanguageIcon('unknown-language'), codeLanguageIcon('text'))
  assert.match(codeLanguageIcon('text').body, /currentColor/)
})
