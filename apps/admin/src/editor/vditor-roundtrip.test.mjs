import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { normaliseVditorMarkdown, serializeVditorIr } from './vditor-serialization.ts'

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
assert.ok(Lute, 'Lute runtime must be available from the pinned Vditor package')

function createLute() {
  const lute = Lute.New()
  // Mirrors the Vditor options used by vditor-workbench.tsx.
  lute.SetSanitize(true)
  lute.SetCallout(true)
  lute.SetHeadingID(true)
  lute.SetInlineMath(true)
  lute.SetFootnotes(true)
  lute.SetGFMAutoLink(false)
  lute.SetVditorCodeBlockPreview(true)
  lute.SetVditorMathBlockPreview(true)
  lute.SetAutoSpace(false)
  lute.SetFixTermTypo(false)
  lute.SetChineseParagraphBeginningSpace(false)
  lute.SetRenderListStyle(false)
  return lute
}

function roundtrip(markdown) {
  const lute = createLute()
  return serializeVditorIr(lute.Md2VditorIRDOM(markdown), lute)
}

const fence = '`'.repeat(3)
const fixture = [
  '---',
  'title: 往返保真样例',
  'tags:',
  '  - northframe',
  '---',
  '',
  '# 一级标题',
  '',
  '中文段落与 **粗体**、*斜体*、~~删除线~~、`行内代码`。',
  '',
  '第一行硬换行  ',
  '第二行硬换行',
  '',
  '- 列表中的硬换行  ',
  '  续行内容',
  '',
  '- [ ] 待办事项',
  '- [x] 已完成事项',
  '- 普通列表项',
  '',
  '> 引用段落',
  '',
  ':::tip',
  '这是 Northframe 的提示块。',
  ':::',
  '',
  '<!-- more -->',
  '',
  '| 项目 | 状态 |',
  '| --- | --- |',
  '| IR | 正常 |',
  '',
  '行内公式 \\\\(x^2 + y^2\\\\) 与块公式：',
  '',
  '$$',
  'E = mc^2',
  '$$',
  '',
  fence + 'mermaid',
  'graph LR',
  '  A[Markdown] --> B[IR]',
  fence,
  '',
  fence + 'md',
  '- [ ] 这段代码里的标记不能被改写',
  '| - | - |',
  fence,
  '',
  '<div class="note">原始 HTML 保持文本</div>',
  '',
  '[安全链接](https://example.com/path?a=1&b=2)',
  '',
  '[^1]: 脚注内容',
  '',
  '结尾段落。',
  '',
].join('\n')

test('IR round-trip preserves semantic Markdown constructs', () => {
  const output = roundtrip(fixture)

  assert.match(output, /^---\ntitle: 往返保真样例\ntags:\n {2}- northframe\n---\n\n# 一级标题/m)
  assert.match(output, /:::tip\n这是 Northframe 的提示块。\n:::/)
  assert.match(output, /<!-- more -->/)
  assert.match(output, /^\| 项目 \| 状态 \|$/m)
  assert.match(output, /^\| --- \| --- \|$/m)
  // Lute pads table cells to a common width; that is a documented, idempotent
  // canonicalisation, not content loss.
  assert.match(output, /^\| IR\s+\| 正常 \|$/m)
  assert.match(output, /^\$\$$/m)
  assert.match(output, /E = mc\^2/)
  assert.match(output, new RegExp('^' + fence + 'mermaid$', 'm'))
  assert.match(output, /graph LR/)
  assert.match(output, /A\[Markdown\] --> B\[IR\]/)
  assert.match(output, /<div class="note">原始 HTML 保持文本<\/div>/)
  assert.match(output, /\[安全链接\]\(https:\/\/example\.com\/path\?a=1&b=2\)/)
  assert.match(output, /- \[ \] 待办事项/)
  assert.match(output, /- \[x\] 已完成事项/)
  assert.match(output, /第一行硬换行 {2}\n第二行硬换行/)
  assert.match(output, /- 列表中的硬换行 {2}\n {2}续行内容/)
  assert.doesNotMatch(output, /\uFFFD/)
  assert.doesNotMatch(output, /\uE000NFBR\uE001/)
})

test('code fence contents are not rewritten by normalisation', () => {
  const output = roundtrip(fixture)
  assert.match(output, new RegExp(fence + 'md\\n- \\[ \\] 这段代码里的标记不能被改写\\n\\| - \\| - \\|\\n' + fence))
})

test('normalised IR round-trips are idempotent', () => {
  const once = roundtrip(fixture)
  const twice = roundtrip(once)
  const thrice = roundtrip(twice)
  assert.equal(twice, once)
  assert.equal(thrice, twice)
})

test('hard breaks survive in blockquotes and stay HTML inside table cells', () => {
  assert.equal(roundtrip('> 第一行  \n> 第二行\n'), '> 第一行  \n> 第二行\n')
  const table = roundtrip('| a | b |\n| --- | --- |\n| x<br>y | z |\n')
  assert.match(table, /\| x<br>y\s+\| z \|/)
})

test('task-list serialisation does not grow whitespace across saves', () => {
  const once = roundtrip('- [ ] a\n- [x] b\n')
  const twice = roundtrip(once)
  assert.equal(once, '- [ ] a\n- [x] b\n')
  assert.equal(twice, once)
})
