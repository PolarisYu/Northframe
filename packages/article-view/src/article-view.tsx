import React, { type CSSProperties, type ReactNode } from 'react'

export interface ArticleViewCoverPosition {
  x: number
  y: number
}

/** Structural metadata shared by public content and editor previews. */
export interface ArticleViewMetadata {
  title: string
  summary: string
  publishedAt: string
  category: string
  tags: string[]
  cover?: string | null | undefined
  coverPosition?: ArticleViewCoverPosition | null | undefined
  template: string
  slug?: string
}

export interface ArticleViewTocEntry {
  id: string
  text: string
  level: 2 | 3
}

export interface ArticleViewMetaOptions {
  compact: boolean
}

export interface ArticleViewProps {
  metadata: ArticleViewMetadata
  template?: string
  toc?: ArticleViewTocEntry[]
  /** Custom back link (Next.js Link on the public site, inert span in preview). */
  renderBackLink?: () => ReactNode
  /** Cover background image + scrim inside `.article-header` / `.photo-header`. */
  renderCover?: () => ReactNode
  /** Inner children of `.article-meta` (date, category, view counter, tags…). */
  renderMeta: (options: ArticleViewMetaOptions) => ReactNode
  /** Side-rail TOC (desktop article-aside / log-rail). */
  renderToc?: (entries: ArticleViewTocEntry[]) => ReactNode
  /** Optional after-header disclosure TOC (mobile CollapsibleToc on public site). */
  renderAfterHeader?: (entries: ArticleViewTocEntry[]) => ReactNode
  /** Rendered Markdown body; the host provides its sanitized `.prose` pipeline. */
  body: ReactNode
  /** Extra markup after the body (for example Project Log node UI). */
  afterBody?: ReactNode
  /** Custom footer for Editorial Serif; defaults to the tag list. */
  footer?: ReactNode
  /** Admin preview wraps the template with `.nf-article-preview` classes. */
  wrapperClassName?: string
  /** Value for `data-template` on the preview wrapper. */
  dataTemplate?: string
}

function coverStyle(metadata: ArticleViewMetadata): CSSProperties | undefined {
  if (!metadata.cover) return undefined
  return {
    '--cover-x': `${metadata.coverPosition?.x ?? 0}%`,
    '--cover-y': `${metadata.coverPosition?.y ?? 0}%`,
  } as CSSProperties
}

function defaultCover(metadata: ArticleViewMetadata) {
  if (!metadata.cover) return null
  return (
    <>
      <div className="article-cover-bg" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={metadata.cover} alt="" decoding="async" />
      </div>
      <div className="article-cover-scrim" aria-hidden="true" />
    </>
  )
}

function PhotoStyleHeader({
  metadata,
  label,
  toc,
  renderBackLink,
  renderCover,
  renderMeta,
  renderAfterHeader,
}: {
  metadata: ArticleViewMetadata
  label: string
  toc: ArticleViewTocEntry[]
  renderBackLink?: (() => ReactNode) | undefined
  renderCover?: (() => ReactNode) | undefined
  renderMeta: ArticleViewProps['renderMeta']
  renderAfterHeader?: ((entries: ArticleViewTocEntry[]) => ReactNode) | undefined
}) {
  return (
    <>
      <header className={metadata.cover ? 'photo-header has-cover' : 'photo-header'} style={coverStyle(metadata)}>
        {renderCover ? renderCover() : defaultCover(metadata)}
        <div className="article-header-inner">
          {renderBackLink ? renderBackLink() : null}
          <p className="eyebrow">{label} / {metadata.category}</p>
          <h1>{metadata.title}</h1>
          <p className="photo-summary">{metadata.summary}</p>
          <div className="article-meta">{renderMeta({ compact: true })}</div>
        </div>
      </header>
      {toc.length > 0 && renderAfterHeader ? renderAfterHeader(toc) : null}
    </>
  )
}

function EditorialHeader({
  metadata,
  renderBackLink,
  renderCover,
  renderMeta,
}: {
  metadata: ArticleViewMetadata
  renderBackLink?: (() => ReactNode) | undefined
  renderCover?: (() => ReactNode) | undefined
  renderMeta: ArticleViewProps['renderMeta']
}) {
  return (
    <header className={metadata.cover ? 'article-header has-cover' : 'article-header'} style={coverStyle(metadata)}>
      {renderCover ? renderCover() : defaultCover(metadata)}
      <div className="article-header-inner">
        {renderBackLink ? renderBackLink() : null}
        <p className="eyebrow">EDITORIAL / {metadata.category}</p>
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <div className="article-meta">{renderMeta({ compact: false })}</div>
      </div>
    </header>
  )
}

/**
 * Shared article template shell. The public site supplies Next.js links, view
 * counters, interactive galleries and public TOC components; the admin preview
 * supplies inert equivalents and an anchored Markdown body. Markup and class
 * names stay identical so both surfaces share the same template contract.
 */
export function ArticleView({
  metadata,
  template = metadata.template,
  toc = [],
  renderBackLink,
  renderCover,
  renderMeta,
  renderToc,
  renderAfterHeader,
  body,
  afterBody,
  footer,
  wrapperClassName,
  dataTemplate,
}: ArticleViewProps) {
  let content: ReactNode

  if (template === 'editorial-serif') {
    content = (
      <div className="shell page-section template-serif">
        <EditorialHeader
          metadata={metadata}
          renderBackLink={renderBackLink}
          renderCover={renderCover}
          renderMeta={renderMeta}
        />
        <article className="serif-column">
          {body}
          {footer ?? (
            <footer className="serif-footer">
              <span>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join(' · ') : '—'}</span>
            </footer>
          )}
        </article>
      </div>
    )
  } else if (template === 'photo-journal') {
    content = (
      <div className="shell page-section template-photo">
        <PhotoStyleHeader
          metadata={metadata}
          label="PHOTO JOURNAL"
          toc={toc}
          renderBackLink={renderBackLink}
          renderCover={renderCover}
          renderMeta={renderMeta}
          renderAfterHeader={renderAfterHeader}
        />
        <article className="photo-body">{body}</article>
      </div>
    )
  } else if (template === 'swiss-research') {
    content = (
      <div className="shell page-section template-research">
        <PhotoStyleHeader
          metadata={metadata}
          label="SWISS RESEARCH"
          toc={toc}
          renderBackLink={renderBackLink}
          renderCover={renderCover}
          renderMeta={renderMeta}
          renderAfterHeader={renderAfterHeader}
        />
        <div className="research-layout">
          <aside className="article-aside research-aside" aria-label="章节目录">
            <div className="article-aside-inner">{renderToc?.(toc)}</div>
          </aside>
          <article className="research-body">{body}</article>
        </div>
      </div>
    )
  } else if (template === 'project-log') {
    content = (
      <article className="shell page-section template-log">
        <PhotoStyleHeader
          metadata={metadata}
          label="PROJECT LOG"
          toc={toc}
          renderBackLink={renderBackLink}
          renderCover={renderCover}
          renderMeta={renderMeta}
          renderAfterHeader={renderAfterHeader}
        />
        <div className="log-layout">
          <aside className="log-rail" aria-label="章节目录">
            {renderToc?.(toc)}
          </aside>
          {body}
        </div>
        {afterBody}
      </article>
    )
  } else {
    content = (
      <article className="shell page-section template-metro">
        <PhotoStyleHeader
          metadata={metadata}
          label="METRO TECHNICAL"
          toc={toc}
          renderBackLink={renderBackLink}
          renderCover={renderCover}
          renderMeta={renderMeta}
          renderAfterHeader={renderAfterHeader}
        />
        <div className="article-layout">
          <aside className="article-aside" aria-label="章节目录">
            <div className="article-aside-inner">{renderToc?.(toc)}</div>
          </aside>
          {body}
        </div>
      </article>
    )
  }

  if (wrapperClassName) {
    return (
      <div className={wrapperClassName} data-template={dataTemplate ?? template}>
        {content}
      </div>
    )
  }
  return content
}
