import { useMemo, type CSSProperties } from 'react'
import type { PreviewRenderContext } from '@northframe/editor'
import { prepareMarkdown, type TocEntry } from '@northframe/ui/headings'
import type { ArticlePreviewMetadata } from './article-document'
import './editor/article-preview.css'
import './editor/preview-prose.css'

function coverStyle(metadata: ArticlePreviewMetadata): CSSProperties {
  return {
    '--cover-x': `${metadata.coverPosition.x}%`,
    '--cover-y': `${metadata.coverPosition.y}%`,
  } as CSSProperties
}

function formatPreviewDate(value: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(date)
}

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
    <div className="article-meta">
      {date ? <time dateTime={metadata.publishedAt}>{compact ? date : `发布于 ${date}`}</time> : null}
      {metadata.category ? <span>{metadata.category}</span> : null}
      <span className="preview-meta-note">版式预览</span>
      {metadata.tags.length > 0 ? (
        <span className="article-tags">{metadata.tags.map((tag) => `#${tag}`).join(' / ')}</span>
      ) : null}
    </div>
  )
}

function PreviewToc({ entries }: { entries: TocEntry[] }) {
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

function PreviewHeader({ metadata, label, serif = false }: {
  metadata: ArticlePreviewMetadata
  label: string
  serif?: boolean
}) {
  const className = serif
    ? (metadata.cover ? 'article-header has-cover' : 'article-header')
    : (metadata.cover ? 'photo-header has-cover' : 'photo-header')
  return (
    <header className={className} style={coverStyle(metadata)}>
      <PreviewCover metadata={metadata} />
      <div className="article-header-inner">
        <span className="text-action preview-back-link" aria-hidden="true"><span aria-hidden="true">&lt;</span> 返回归档</span>
        <p className="eyebrow">{label} / {metadata.category || '未分类'}</p>
        <h1>{metadata.title}</h1>
        {metadata.summary ? <p className={serif ? 'photo-summary' : 'photo-summary'}>{metadata.summary}</p> : null}
        <PreviewMeta metadata={metadata} compact={!serif} />
      </div>
    </header>
  )
}

function AnchoredBody({ context }: { context: PreviewRenderContext }) {
  return <div className="prose">{context.renderAnchoredBlocks()}</div>
}

/**
 * Editor preview chrome. The body blocks come from `<Editor>` anchored helpers,
 * so edit-mode clicks and scroll sync map to the exact public template frame
 * and shared prose stylesheet (`nf-prose-preview`).
 */
export function NorthframeEditorPreview({ metadata, context }: {
  metadata: ArticlePreviewMetadata
  context: PreviewRenderContext
}) {
  const toc = useMemo(() => prepareMarkdown(context.source).toc, [context.source])
  const template = metadata.template

  if (template === 'editorial-serif') {
    return (
      <div className="nf-article-preview nf-prose-preview" data-template={template}>
        <div className="shell page-section template-serif">
          <PreviewHeader metadata={metadata} label="EDITORIAL" serif />
          <article className="serif-column">
            <AnchoredBody context={context} />
            <footer className="serif-footer">
              <span>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join(' · ') : '—'}</span>
            </footer>
          </article>
        </div>
      </div>
    )
  }

  if (template === 'photo-journal') {
    return (
      <div className="nf-article-preview nf-prose-preview" data-template={template}>
        <div className="shell page-section template-photo">
          <PreviewHeader metadata={metadata} label="PHOTO JOURNAL" />
          <article className="photo-body">
            <AnchoredBody context={context} />
          </article>
        </div>
      </div>
    )
  }

  if (template === 'swiss-research') {
    return (
      <div className="nf-article-preview nf-prose-preview" data-template={template}>
        <div className="shell page-section template-research">
          <PreviewHeader metadata={metadata} label="SWISS RESEARCH" />
          <div className="research-layout">
            <aside className="article-aside research-aside" aria-label="章节目录">
              <div className="article-aside-inner"><PreviewToc entries={toc} /></div>
            </aside>
            <article className="research-body">
              <AnchoredBody context={context} />
            </article>
          </div>
        </div>
      </div>
    )
  }

  if (template === 'project-log') {
    return (
      <div className="nf-article-preview nf-prose-preview" data-template={template}>
        <article className="shell page-section template-log">
          <PreviewHeader metadata={metadata} label="PROJECT LOG" />
          <div className="log-layout">
            <aside className="log-rail" aria-label="章节目录">
              <PreviewToc entries={toc} />
            </aside>
            <AnchoredBody context={context} />
          </div>
        </article>
      </div>
    )
  }

  return (
    <div className="nf-article-preview nf-prose-preview" data-template="metro-technical">
      <article className="shell page-section template-metro">
        <PreviewHeader metadata={metadata} label="METRO TECHNICAL" />
        <div className="article-layout">
          <aside className="article-aside" aria-label="章节目录">
            <div className="article-aside-inner"><PreviewToc entries={toc} /></div>
          </aside>
          <AnchoredBody context={context} />
        </div>
      </article>
    </div>
  )
}
