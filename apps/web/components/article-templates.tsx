import Link from 'next/link'
import type { PublicMetadata } from '@northframe/content'
import { formatDate } from '../lib/content'
import { Markdown } from './markdown'
import { ViewCounter } from './view-counter'
import { ArticleToc, CollapsibleToc } from './article-toc'
import { PhotoJournalGallery } from './photo-gallery'
import { ProjectLogNodes } from './project-log-nodes'
import { extractToc, type TocEntry } from '../lib/toc'

export interface TemplateProps {
  metadata: PublicMetadata
  content: string
}

function BackLink() {
  return <Link className="text-action" href="/archive"><span aria-hidden="true">&lt;</span> 返回归档</Link>
}

function Meta({ metadata, compact = false }: { metadata: PublicMetadata; compact?: boolean }) {
  return (
    <div className="article-meta">
      <time dateTime={metadata.publishedAt}>{compact ? formatDate(metadata.publishedAt) : `发布于 ${formatDate(metadata.publishedAt)}`}</time>
      <span>{metadata.category}</span>
      <ViewCounter slug={metadata.slug} />
      {metadata.tags.length > 0 ? (
        <span className="article-tags">{metadata.tags.map((tag) => `#${tag}`).join(' / ')}</span>
      ) : null}
    </div>
  )
}

/** Shared Photo Journal-style opening: back link, eyebrow, large title, summary, meta. */
function PhotoStyleHeader({ metadata, label, toc }: {
  metadata: PublicMetadata
  label: string
  toc?: TocEntry[]
}) {
  return (
    <header className="photo-header">
      <BackLink />
      <p className="eyebrow">{label} / {metadata.category}</p>
      <h1>{metadata.title}</h1>
      <p className="photo-summary">{metadata.summary}</p>
      <Meta metadata={metadata} compact />
      {toc && toc.length > 0 ? <CollapsibleToc entries={toc} /> : null}
    </header>
  )
}

/** Metro 技术长文：左侧章节目录 + 窄阅读列的网格排版（默认模板）。 */
export function MetroTechnical({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return (
    <article className="shell page-section template-metro">
      <PhotoStyleHeader metadata={metadata} label="METRO TECHNICAL" toc={toc} />
      <div className="article-layout">
        <aside className="article-aside" aria-label="章节目录">
          <div className="article-aside-inner">
            <ArticleToc entries={toc} />
          </div>
        </aside>
        <Markdown>{content}</Markdown>
      </div>
    </article>
  )
}

/** Editorial Serif：居中单栏、衬线正文、慢阅读节奏。 */
export function EditorialSerif({ metadata, content }: TemplateProps) {
  return (
    <div className="shell page-section template-serif">
      <header className="article-header">
        <BackLink />
        <p className="eyebrow">EDITORIAL / {metadata.category}</p>
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <Meta metadata={metadata} />
      </header>
      <article className="serif-column">
        <Markdown>{content}</Markdown>
        <footer className="serif-footer">
          <span>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join(' · ') : '—'}</span>
        </footer>
      </article>
    </div>
  )
}

/** Swiss Research：编号章节、研究式网格，元数据与索引并列。 */
export function SwissResearch({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return (
    <div className="shell page-section template-research">
      <PhotoStyleHeader metadata={metadata} label="SWISS RESEARCH" toc={toc} />
      <div className="research-layout">
        <aside className="article-aside research-aside" aria-label="章节目录">
          <div className="article-aside-inner">
            <ArticleToc entries={toc} />
          </div>
        </aside>
        <article className="research-body">
          <Markdown>{content}</Markdown>
        </article>
      </div>
    </div>
  )
}

/** Photo Journal：大图引导、图注式排版、宽幅正文。 */
export function PhotoJournal({ metadata, content }: TemplateProps) {
  return (
    <div className="shell page-section template-photo">
      <PhotoStyleHeader metadata={metadata} label="PHOTO JOURNAL" />
      {metadata.cover ? (
        <figure className="photo-cover">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={metadata.cover} alt={metadata.title} loading="lazy" decoding="async" />
        </figure>
      ) : null}
      <article className="photo-body">
        <Markdown galleryComponent={PhotoJournalGallery}>{content}</Markdown>
      </article>
    </div>
  )
}

/** Project Log：状态化头部 + 左侧章节目录轨道。 */
export function ProjectLog({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return (
    <article className="shell page-section template-log">
      <PhotoStyleHeader metadata={metadata} label="PROJECT LOG" toc={toc} />
      <div className="log-layout">
        <aside className="log-rail" aria-label="章节目录">
          <ArticleToc entries={toc} />
        </aside>
        <Markdown>{content}</Markdown>
      </div>
      <ProjectLogNodes />
    </article>
  )
}

export const articleTemplates = {
  'metro-technical': MetroTechnical,
  'editorial-serif': EditorialSerif,
  'swiss-research': SwissResearch,
  'photo-journal': PhotoJournal,
  'project-log': ProjectLog,
} as const

export function ArticleTemplate({ metadata, content }: TemplateProps) {
  const Component = articleTemplates[metadata.template] ?? MetroTechnical
  return <Component metadata={metadata} content={content} />
}
