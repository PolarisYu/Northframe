import { useMemo, useRef } from 'react'
import { ArticleView } from '@northframe/article-view'
import type { PreviewRenderContext } from '@northframe/editor'
import type { ArticleViewTocEntry } from '@northframe/article-view'
import type { ArticlePreviewMetadata } from './article-document'
import { collectPreviewToc, type PreviewTocCache } from './editor/preview-toc'
import './editor/article-preview.css'
import './editor/preview-prose.css'

function formatPreviewDate(value: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return previewDateFormatter.format(date)
}

const previewDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Shanghai',
})

function PreviewCover({ metadata }: { metadata: ArticlePreviewMetadata }) {
  if (!metadata.cover) return null
  return (
    <>
      <div className="article-cover-bg" aria-hidden="true">
        <img src={metadata.cover} alt="" decoding="async" />
      </div>
      <div className="article-cover-scrim" aria-hidden="true" />
    </>
  )
}

function PreviewMeta({ metadata, compact = false }: { metadata: ArticlePreviewMetadata; compact?: boolean }) {
  const date = formatPreviewDate(metadata.publishedAt)
  return (
    <>
      {date ? <time dateTime={metadata.publishedAt}>{compact ? date : `发布于 ${date}`}</time> : null}
      {metadata.category ? <span>{metadata.category}</span> : null}
      <span className="preview-meta-note">版式预览</span>
      {metadata.tags.length > 0 ? (
        <span className="article-tags">{metadata.tags.map((tag) => `#${tag}`).join(' / ')}</span>
      ) : null}
    </>
  )
}

function PreviewToc({ entries }: { entries: ArticleViewTocEntry[] }) {
  if (entries.length === 0) return null
  return (
    <nav className="article-toc" aria-label="章节目录预览">
      <span className="article-toc-label">CONTENTS</span>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id} data-level={entry.level}>
            <span className="article-toc-item">{entry.text}</span>
          </li>
        ))}
      </ol>
    </nav>
  )
}

function AnchoredBody({ context }: { context: PreviewRenderContext }) {
  return <div className="prose">{context.renderAnchoredBlocks()}</div>
}

/**
 * Editor preview chrome built from the same shared template shell as the
 * public site. Role-specific slots replace Next links/view counters with inert
 * preview elements while Markdown blocks arrive from `<Editor>` anchors.
 */
export function NorthframeEditorPreview({ metadata, context }: {
  metadata: ArticlePreviewMetadata
  context: PreviewRenderContext
}) {
  const tocCacheRef = useRef<PreviewTocCache | null>(null)
  if (tocCacheRef.current === null) tocCacheRef.current = new Map()
  const toc = useMemo(
    () => collectPreviewToc(context.blocks, tocCacheRef.current ?? undefined),
    [context.blocks],
  )
  return (
    <ArticleView
      metadata={metadata}
      toc={toc}
      wrapperClassName="nf-article-preview nf-prose-preview"
      dataTemplate={metadata.template}
      renderBackLink={() => (
        <span className="text-action preview-back-link" aria-hidden="true"><span aria-hidden="true">&lt;</span> 返回归档</span>
      )}
      renderCover={() => <PreviewCover metadata={metadata} />}
      renderMeta={({ compact }) => <PreviewMeta metadata={metadata} compact={compact} />}
      renderToc={(entries) => <PreviewToc entries={entries} />}
      body={<AnchoredBody context={context} />}
    />
  )
}
