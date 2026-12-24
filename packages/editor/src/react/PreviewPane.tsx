import React, { forwardRef, useMemo, type ReactNode } from 'react'
import type { EditorAdapter, EditorBlock, PreviewRenderContext } from '../types'

interface PreviewPaneProps {
  adapter: EditorAdapter
  source: string
  blocks: EditorBlock[]
  className?: string
  activeBlockId?: string | null
  renderActive?: ((block: EditorBlock) => ReactNode) | null
  onScroll?: () => void
  onLoadCapture?: () => void
}

export const PreviewPane = forwardRef<HTMLDivElement, PreviewPaneProps>(function PreviewPane({
  adapter,
  source,
  blocks,
  className = '',
  activeBlockId = null,
  renderActive = null,
  onScroll,
  onLoadCapture,
}, ref) {
  const renderBlock = (block: EditorBlock): ReactNode => {
    if (adapter.renderBlock) return adapter.renderBlock(block)
    if (adapter.renderMarkdown) return adapter.renderMarkdown(block.text)
    return <pre className="nfe-preview-fallback">{block.text}</pre>
  }

  const renderAnchoredBlock = (block: EditorBlock, options?: { className?: string }) => {
    const editing = activeBlockId === block.id && renderActive !== null
    return (
      <div
        key={block.id}
        className={`nfe-anchor ${editing ? 'is-editing' : ''} ${options?.className ?? ''}`.trim()}
        data-editor-anchor={block.id}
        data-editor-anchor-start={block.lineStart}
        data-editor-anchor-end={block.lineEnd}
        data-editor-block-kind={block.kind}
      >
        {editing && renderActive ? renderActive(block) : (
          <div className="nfe-anchor-content">{renderBlock(block)}</div>
        )}
      </div>
    )
  }

  const context: PreviewRenderContext = useMemo(() => ({
    source,
    blocks,
    renderBlock,
    renderAnchoredBlock,
    renderAnchoredBlocks: () => blocks.map((block) => renderAnchoredBlock(block)),
    renderBlockList: () => <div className="nfe-anchored-list">{blocks.map((block) => renderAnchoredBlock(block))}</div>,
  }), [adapter, source, blocks, activeBlockId, renderActive])

  const content = adapter.renderPreview
    ? adapter.renderPreview(context)
    : <div className="nfe-preview-document">{context.renderAnchoredBlocks()}</div>

  return (
    <div
      ref={ref}
      className={`nfe-preview ${className}`.trim()}
      data-nfe-preview=""
      onScroll={onScroll}
      onLoadCapture={onLoadCapture}
    >
      {content}
    </div>
  )
})
