import Link from 'next/link'
import { ArticleView, type ArticleViewProps, type ArticleViewTocEntry } from '@northframe/article-view'
import type { PublicMetadata } from '@northframe/content'
import { formatDate } from '../lib/content'
import { Markdown } from './markdown'
import { ViewCounter } from './view-counter'
import { ArticleToc, CollapsibleToc } from './article-toc'
import { PhotoJournalGallery } from './photo-gallery'
import { ProjectLogNodes } from './project-log-nodes'
import { galleryImageSrcSet } from './gallery-media'
import { extractToc } from '../lib/toc'

export interface TemplateProps {
  metadata: PublicMetadata
  content: string
}

function ArticleCover({ metadata }: { metadata: PublicMetadata }) {
  if (!metadata.cover) return null
  const srcSet = galleryImageSrcSet(metadata.cover)
  return (
    <>
      <div className="article-cover-bg" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={metadata.cover}
          srcSet={srcSet}
          sizes={srcSet ? '(max-width: 1120px) calc(100vw - 32px), 1080px' : undefined}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
      </div>
      <div className="article-cover-scrim" aria-hidden="true" />
    </>
  )
}

function BackLink() {
  return <Link className="text-action" href="/archive"><span aria-hidden="true">&lt;</span> 返回归档</Link>
}

function Meta({ metadata, compact = false }: { metadata: PublicMetadata; compact?: boolean }) {
  return (
    <>
      <time dateTime={metadata.publishedAt}>{compact ? formatDate(metadata.publishedAt) : `发布于 ${formatDate(metadata.publishedAt)}`}</time>
      <span>{metadata.category}</span>
      <ViewCounter slug={metadata.slug} />
      {metadata.tags.length > 0 ? (
        <span className="article-tags">{metadata.tags.map((tag) => `#${tag}`).join(' / ')}</span>
      ) : null}
    </>
  )
}

function sharedProps(
  metadata: PublicMetadata,
  content: string,
  options: {
    template: string
    toc?: ArticleViewTocEntry[]
    mobileToc?: boolean
    body?: ArticleViewProps['body']
    afterBody?: ArticleViewProps['afterBody']
  },
): ArticleViewProps {
  return {
    metadata,
    template: options.template,
    toc: options.toc ?? [],
    renderBackLink: () => <BackLink />,
    renderCover: () => <ArticleCover metadata={metadata} />,
    renderMeta: ({ compact }) => <Meta metadata={metadata} compact={compact} />,
    renderToc: (entries) => <ArticleToc entries={entries} />,
    ...(options.mobileToc ? { renderAfterHeader: (entries: ArticleViewTocEntry[]) => <CollapsibleToc entries={entries} /> } : {}),
    body: options.body ?? <Markdown>{content}</Markdown>,
    ...(options.afterBody ? { afterBody: options.afterBody } : {}),
  }
}

/** Metro 技术长文：左侧章节目录 + 窄栏阅读列（默认模板）。 */
export function MetroTechnical({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return <ArticleView {...sharedProps(metadata, content, { template: 'metro-technical', toc, mobileToc: true })} />
}

/** Editorial Serif：衬线字体、宽松行高、阅读优先。 */
export function EditorialSerif({ metadata, content }: TemplateProps) {
  return <ArticleView {...sharedProps(metadata, content, { template: 'editorial-serif' })} />
}

/** Swiss Research：编号章节、研究式网格与单元类型。 */
export function SwissResearch({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return <ArticleView {...sharedProps(metadata, content, { template: 'swiss-research', toc, mobileToc: true })} />
}

/** Photo Journal：摄影集画册式排版，支持画廊与图注。 */
export function PhotoJournal({ metadata, content }: TemplateProps) {
  return (
    <ArticleView
      {...sharedProps(metadata, content, {
        template: 'photo-journal',
        body: <Markdown galleryComponent={PhotoJournalGallery}>{content}</Markdown>,
      })}
    />
  )
}

/** Project Log：状态抬头 + 章节目录 + 时间线。 */
export function ProjectLog({ metadata, content }: TemplateProps) {
  const toc = extractToc(content)
  return (
    <ArticleView
      {...sharedProps(metadata, content, {
        template: 'project-log',
        toc,
        mobileToc: true,
        afterBody: <ProjectLogNodes />,
      })}
    />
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
  if (metadata.template === 'editorial-serif') return <EditorialSerif metadata={metadata} content={content} />
  if (metadata.template === 'swiss-research') return <SwissResearch metadata={metadata} content={content} />
  if (metadata.template === 'photo-journal') return <PhotoJournal metadata={metadata} content={content} />
  if (metadata.template === 'project-log') return <ProjectLog metadata={metadata} content={content} />
  return <MetroTechnical metadata={metadata} content={content} />
}
