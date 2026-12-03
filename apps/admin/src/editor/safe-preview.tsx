import { createElement, memo, useMemo, type ReactNode } from 'react'
import {
  parseInlineTokens,
  parsePreviewBlocks,
  type InlineToken,
  type PreviewBlock,
} from './safe-preview-model'

function renderInline(text: string): ReactNode[] {
  return parseInlineTokens(text).map((token: InlineToken, index) => {
    const key = `${token.type}-${index}`

    if (token.type === 'code') return <code key={key}>{token.value}</code>
    if (token.type === 'strong') return <strong key={key}>{token.value}</strong>
    if (token.type === 'emphasis') return <em key={key}>{token.value}</em>
    if (token.type === 'math') {
      return <code className="preview-inline-math" aria-label={`Math source: ${token.value}`} key={key}>{token.value}</code>
    }
    if (token.type === 'image') {
      return (
        <span className="preview-image-placeholder" key={key}>
          Image not loaded in lab: {token.alt || 'unlabeled image'}
        </span>
      )
    }
    if (token.type === 'link') {
      if (!token.href) {
        return (
          <span className="preview-blocked-link" title="Unsafe link destination removed" key={key}>
            {token.label}
            <span className="sr-only"> (unsafe link removed)</span>
          </span>
        )
      }
      const external = /^https?:/i.test(token.href)
      return (
        <a
          href={token.href}
          key={key}
          target={external ? '_blank' : undefined}
          rel={external ? 'noreferrer noopener' : undefined}
        >
          {token.label}
        </a>
      )
    }
    return <span key={key}>{token.value}</span>
  })
}

function renderBlock(block: PreviewBlock, index: number): ReactNode {
  const key = `${block.type}-${index}`

  if (block.type === 'heading') {
    return createElement(
      `h${block.level}`,
      { className: 'preview-heading', key },
      renderInline(block.text),
    )
  }
  if (block.type === 'paragraph') return <p key={key}>{renderInline(block.text)}</p>
  if (block.type === 'quote') return <blockquote key={key}>{renderInline(block.text)}</blockquote>
  if (block.type === 'rule') return <hr key={key} />
  if (block.type === 'code') {
    return (
      <div className="preview-code-block" key={key}>
        {block.language ? <span className="preview-code-language">{block.language}</span> : null}
        <pre tabIndex={0}><code>{block.code}</code></pre>
      </div>
    )
  }
  if (block.type === 'math') {
    return (
      <div className="preview-math-block" key={key}>
        <span>Math source · not rendered in this lab</span>
        <pre tabIndex={0}><code>{block.code}</code></pre>
      </div>
    )
  }
  if (block.type === 'list') {
    const items = block.items.map((item, itemIndex) => (
      <li key={`${itemIndex}-${item}`}>{renderInline(item)}</li>
    ))
    return block.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>
  }

  return null
}

export const SafePreview = memo(function SafePreview({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => parsePreviewBlocks(markdown), [markdown])

  return (
    <article className="safe-preview" aria-label="Safe Markdown preview">
      {blocks.length > 0 ? blocks.map(renderBlock) : <p className="muted">Nothing to preview yet.</p>}
    </article>
  )
})
