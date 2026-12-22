import type { ReactNode } from 'react'
import type { AboutSettings, SocialLink } from '@northframe/content/site'
import type {
  ChangelogPageSettings,
  LibraryPageSettings,
  LinksPageSettings,
  NowPageSettings,
  ProjectsPageSettings,
  ResourcesPageSettings,
} from '@northframe/content/site'
import { Markdown } from './markdown'
import { SocialLinks } from './social-links'

export function AboutProfile({
  about,
  fallbackName,
  social,
}: {
  about: AboutSettings
  fallbackName: string
  social: SocialLink[]
}) {
  const authorName = about.name.trim() || fallbackName
  const initial = [...authorName][0]?.toUpperCase() || 'N'
  return (
    <>
      <header className="about-profile">
        <div className="about-avatar">
          {about.avatar ? (
            // Avatar settings are public/HTTPS URLs, so the static image loader cannot be used.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={about.avatar} alt={`${authorName} 的头像`} />
          ) : <span aria-hidden="true">{initial}</span>}
        </div>
        <div className="about-profile-copy">
          <p className="eyebrow">ABOUT / PROFILE</p>
          <h1>{authorName}</h1>
          {about.tagline ? <p className="about-tagline">{about.tagline}</p> : null}
          <SocialLinks links={social} />
        </div>
      </header>
      {about.bio.trim() ? (
        <div className="about-bio">
          <Markdown>{about.bio}</Markdown>
        </div>
      ) : null}
    </>
  )
}

function TagList({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null
  return (
    <div className="info-tags" aria-label="标签">
      {tags.map((tag) => <span className="info-tag" key={tag}>#{tag}</span>)}
    </div>
  )
}

function InfoLink({ href, children, className = 'info-link' }: { href: string; children: ReactNode; className?: string }) {
  const external = /^https?:\/\//i.test(href)
  return (
    <a className={className} href={href} {...(external ? { rel: 'noopener noreferrer' } : {})}>
      {children}
    </a>
  )
}

function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="info-empty">{children}</p>
}

export function LinksPageView({ page }: { page: LinksPageSettings }) {
  const total = page.groups.reduce((count, group) => count + group.items.length, 0)
  if (total === 0) return <EmptyNote>还没有添加友链。</EmptyNote>
  return (
    <div className="info-stack">
      {page.groups.map((group) => (
        <section className="info-group" key={group.name}>
          <div className="info-group-head">
            <h2>{group.name}</h2>
            <span>{String(group.items.length).padStart(2, '0')}</span>
          </div>
          {group.items.length === 0 ? <EmptyNote>这个分组暂时是空的。</EmptyNote> : (
            <div className="friend-grid">
              {group.items.map((item) => {
                const initial = [...item.name][0] ?? '?'
                return (
                  <InfoLink key={`${item.name}-${item.url}`} href={item.url} className="friend-card">
                    <span className="friend-avatar">
                      {item.avatar ? (
                        // Settings assets are public/HTTPS URLs, so the static image loader cannot be used.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.avatar} alt="" loading="lazy" decoding="async" />
                      ) : <span aria-hidden="true">{initial}</span>}
                    </span>
                    <span className="friend-copy">
                      <strong>{item.name}</strong>
                      {item.description ? <span className="friend-description">{item.description}</span> : null}
                      <TagList tags={item.tags} />
                      {item.rss ? <span className="friend-rss">RSS</span> : null}
                    </span>
                  </InfoLink>
                )
              })}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

const PROJECT_STATUS_LABELS: Record<ProjectsPageSettings['items'][number]['status'], string> = {
  active: '进行中',
  maintained: '维护中',
  archived: '已归档',
  planned: '计划中',
}

export function ProjectsPageView({ page }: { page: ProjectsPageSettings }) {
  if (page.items.length === 0) return <EmptyNote>还没有添加项目。</EmptyNote>
  return (
    <div className="project-grid">
      {page.items.map((item) => (
        <article className="project-card" key={`${item.name}-${item.url || item.repo || item.period}`}>
          <div className="project-card-head">
            <span className={`project-status is-${item.status}`}>{PROJECT_STATUS_LABELS[item.status]}</span>
            {item.period ? <span className="project-period">{item.period}</span> : null}
          </div>
          <h2>{item.url ? <InfoLink href={item.url}>{item.name}</InfoLink> : item.name}</h2>
          {item.description ? <p>{item.description}</p> : null}
          <TagList tags={item.tags} />
          {item.url || item.repo ? (
            <div className="project-links">
              {item.url ? <InfoLink href={item.url}>访问项目 <span aria-hidden="true">↗</span></InfoLink> : null}
              {item.repo ? <InfoLink href={item.repo}>源码 <span aria-hidden="true">↗</span></InfoLink> : null}
            </div>
          ) : null}
        </article>
      ))}
    </div>
  )
}

function paragraphs(value: string) {
  return value.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
}

export function NowPageView({ page }: { page: NowPageSettings }) {
  if (page.sections.length === 0) return <EmptyNote>还没有填写近况。</EmptyNote>
  return (
    <div className="now-page">
      {page.updatedAt ? <p className="now-updated">更新于 {page.updatedAt}</p> : null}
      <div className="now-grid">
        {page.sections.map((section) => (
          <section className="now-section" key={section.heading}>
            <h2>{section.heading}</h2>
            {paragraphs(section.body).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

const LIBRARY_TYPE_LABELS: Record<LibraryPageSettings['items'][number]['type'], string> = {
  book: '书',
  movie: '影',
  music: '音',
  other: '其他',
}

const LIBRARY_STATUS_LABELS: Record<LibraryPageSettings['items'][number]['status'], string> = {
  planned: '想读 / 想看',
  doing: '在读 / 在看',
  done: '已读 / 已看',
}

export function LibraryPageView({ page }: { page: LibraryPageSettings }) {
  if (page.items.length === 0) return <EmptyNote>还没有添加书影音条目。</EmptyNote>
  return (
    <div className="library-grid">
      {page.items.map((item) => (
        <article className="library-card" key={`${item.title}-${item.creator}-${item.type}`}>
          <div className="library-cover">
            {item.cover ? (
              // Settings assets are public/HTTPS URLs; keep a plain static image.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.cover} alt="" loading="lazy" decoding="async" />
            ) : <span aria-hidden="true">{LIBRARY_TYPE_LABELS[item.type]}</span>}
          </div>
          <div className="library-copy">
            <div className="library-meta">
              <span className={`library-type is-${item.type}`}>{LIBRARY_TYPE_LABELS[item.type]}</span>
              <span>{LIBRARY_STATUS_LABELS[item.status]}</span>
            </div>
            <h2>{item.url ? <InfoLink href={item.url}>{item.title}</InfoLink> : item.title}</h2>
            {item.creator ? <p className="library-creator">{item.creator}</p> : null}
            {item.rating ? <p className="library-rating" aria-label={`评分 ${item.rating}`}>{item.rating}</p> : null}
            {item.note ? <p className="library-note">{item.note}</p> : null}
          </div>
        </article>
      ))}
    </div>
  )
}

export function ResourcesPageView({ page }: { page: ResourcesPageSettings }) {
  const total = page.groups.reduce((count, group) => count + group.items.length, 0)
  if (total === 0) return <EmptyNote>还没有添加资源链接。</EmptyNote>
  return (
    <div className="info-stack">
      {page.groups.map((group) => (
        <section className="info-group" key={group.name}>
          <div className="info-group-head">
            <h2>{group.name}</h2>
            <span>{String(group.items.length).padStart(2, '0')}</span>
          </div>
          {group.items.length === 0 ? <EmptyNote>这个分组暂时是空的。</EmptyNote> : (
            <div className="resource-grid">
              {group.items.map((item) => (
                <InfoLink key={`${item.name}-${item.url}`} href={item.url} className="resource-card">
                  <strong>{item.name} <span aria-hidden="true">↗</span></strong>
                  {item.description ? <span>{item.description}</span> : null}
                  <TagList tags={item.tags} />
                </InfoLink>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

export function ChangelogPageView({ page }: { page: ChangelogPageSettings }) {
  if (page.entries.length === 0) return <EmptyNote>还没有添加更新记录。</EmptyNote>
  return (
    <ol className="changelog-list">
      {page.entries.map((entry, index) => (
        <li className="changelog-entry" key={`${entry.date}-${entry.version}-${entry.title}-${index}`}>
          <div className="changelog-rail" aria-hidden="true"><span /></div>
          <div className="changelog-copy">
            <div className="changelog-meta">
              {entry.date ? <time>{entry.date}</time> : null}
              {entry.version ? <span className="changelog-version">{entry.version}</span> : null}
            </div>
            <h2>{entry.title}</h2>
            {paragraphs(entry.body).map((paragraph, paragraphIndex) => (
              <p key={paragraphIndex}>{paragraph}</p>
            ))}
            <TagList tags={entry.tags} />
          </div>
        </li>
      ))}
    </ol>
  )
}
