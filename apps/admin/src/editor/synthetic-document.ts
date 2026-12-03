export const SYNTHETIC_SECTION_COUNT = 96

export const STARTER_MARKDOWN = `# Northframe editor lab

> **Synthetic content only.** This no-server-write prototype stores recovery text in this browser's IndexedDB. It does not save a server draft or publish content.

Write Markdown on the left, then inspect the deliberately small safe preview. Raw HTML is shown as text, remote images are not loaded, and math remains source until the production renderer is integrated.

## Editing checks

- Chinese IME composition stays in the same CodeMirror instance.
- Switching preview tabs does not unmount the source editor.
- Undo, headings, **bold**, [links](https://example.com), \`code\`, and $E = mc^2$ are available near the keyboard.

\`\`\`ts
const serverWrites = false
\`\`\`
`

/** Generate deterministic synthetic benchmark content, never real user articles. */
export function generateSyntheticLongDocument(sectionCount = SYNTHETIC_SECTION_COUNT): string {
  const count = Math.max(1, Math.min(200, Math.trunc(sectionCount)))
  const blocks: string[] = [
    '# Synthetic long-document performance fixture',
    '',
    '> Generated benchmark data only — not user content. No network request or server write is associated with this document.',
    '',
    `This fixture contains ${count} mixed Chinese and English sections. Use undo to return to the previous lab document.`,
    '',
  ]

  for (let section = 1; section <= count; section += 1) {
    const number = String(section).padStart(3, '0')
    blocks.push(
      `## ${number} · 合成编辑章节 / Synthetic section`,
      '',
      `这是第 ${section} 段用于长文编辑测试的合成中文内容。它模拟持续输入、选区变化、中文 IME 组合以及预览延迟更新，不包含任何真实文章、草稿或用户信息。CodeMirror 的文档实例应在 React 重渲染时保持稳定。`,
      '',
      `The synthetic paragraph for section ${section} mixes **strong text**, *emphasis*, \`inlineCode(${section})\`, and a [safe example link](https://example.com/synthetic/${section}). Repeated prose makes viewport rendering and incremental parsing easier to exercise without copying production content.`,
      '',
      `继续输入时，本地恢复与预览更新分别防抖。公式 $a_${section} + b_${section} = c_${section}$ 仅作为文本标记显示，实验室不会执行 MDX、KaTeX、Mermaid 或原始 HTML。`,
      '',
      `- 合成检查项 ${section}.1：保持撤销历史`,
      `- 合成检查项 ${section}.2：保留中文选区`,
      `- 合成检查项 ${section}.3：移动端切换不卸载编辑器`,
      '',
      `> Synthetic observation ${section}: local recovery and simulated server status are independent.`,
      '',
      '```ts',
      `export const syntheticSection${section} = {`,
      `  index: ${section},`,
      "  source: 'generated-fixture',",
      '  serverWrite: false,',
      '}',
      '```',
      '',
      '$$',
      `t_${section} = \\frac{n_${section}}{1 + n_${section}}`,
      '$$',
      '',
      '---',
      '',
    )
  }

  return blocks.join('\n')
}
