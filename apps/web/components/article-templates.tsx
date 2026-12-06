import Link from 'next/link'
import type { PublicMetadata } from '@northframe/content'
import { formatDate } from '../lib/content'
import { Markdown } from './markdown'
import { ViewCounter } from './view-counter'

export interface TemplateProps {
  metadata: PublicMetadata
  content: string
}

function BackLink() {
  return <Link className="text-action" href="/archive">← 返回归档</Link>
}

function Meta({ metadata, compact = false }: { metadata: PublicMetadata; compact?: boolean }) {
  return (
    <div className="article-meta">
      <time dateTime={metadata.publishedAt}>{compact ? formatDate(metadata.publishedAt) : `发布于 ${formatDate(metadata.publishedAt)}`}</time>
      <span>{metadata.category}</span>
      <ViewCounter slug={metadata.slug} />
    </div>
  )
}

/** Metro 技术长文：左侧信息栏 + 窄阅读列的网格排版（默认模板）。 */
export function MetroTechnical({ metadata, content }: TemplateProps) {
  return (
    <div className="shell page-section template-metro">
      <header className="article-header">
        <BackLink />
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <Meta metadata={metadata} />
      </header>
      <div className="article-layout">
        <aside className="article-aside" aria-label="文章信息">
          <div className="article-aside-inner">
            <span>FILED UNDER</span>
            <p>{metadata.category}</p>
            <span>TAGS</span>
            <p>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join(' / ') : '无标签'}</p>
          </div>
        </aside>
        <Markdown>{content}</Markdown>
      </div>
    </div>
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
  return (
    <div className="shell page-section template-research">
      <header className="research-header">
        <BackLink />
        <div className="research-index" aria-hidden="true">
          <span>DOC / {metadata.slug.toUpperCase()}</span>
          <span>{formatDate(metadata.publishedAt)}</span>
        </div>
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <div className="research-meta">
          <dl>
            <div><dt>分类</dt><dd>{metadata.category}</dd></div>
            <div><dt>标签</dt><dd>{metadata.tags.length > 0 ? metadata.tags.join(' · ') : '—'}</dd></div>
            <div><dt>阅读</dt><dd><ViewCounter slug={metadata.slug} /></dd></div>
          </dl>
        </div>
      </header>
      <article className="research-body">
        <Markdown>{content}</Markdown>
      </article>
    </div>
  )
}

/** Photo Journal：大图引导、图注式排版、宽幅正文。 */
export function PhotoJournal({ metadata, content }: TemplateProps) {
  return (
    <div className="shell page-section template-photo">
      <header className="photo-header">
        <BackLink />
        <p className="eyebrow">PHOTO JOURNAL / {metadata.category}</p>
        <h1>{metadata.title}</h1>
        <p className="photo-summary">{metadata.summary}</p>
        <Meta metadata={metadata} compact />
      </header>
      {metadata.cover ? (
        <figure className="photo-cover">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={metadata.cover} alt={metadata.title} loading="lazy" decoding="async" />
        </figure>
      ) : null}
      <article className="photo-body">
        <Markdown>{content}</Markdown>
      </article>
    </div>
  )
}

/** Project Log：状态化头部、里程碑式左侧轨道。 */
export function ProjectLog({ metadata, content }: TemplateProps) {
  return (
    <div className="shell page-section template-log">
      <header className="log-header">
        <BackLink />
        <div className="log-status">
          <span className="log-chip">项目日志</span>
          <span>{metadata.category}</span>
          <span>{formatDate(metadata.publishedAt)}</span>
        </div>
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <Meta metadata={metadata} />
      </header>
      <div className="log-layout">
        <aside className="log-rail" aria-label="日志信息">
          <p className="eyebrow">LOG ENTRY</p>
          <p>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join('\n') : '未分类'}</p>
        </aside>
        <Markdown>{content}</Markdown>
      </div>
    </div>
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
