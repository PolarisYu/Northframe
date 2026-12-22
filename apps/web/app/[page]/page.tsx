import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import {
  OPTIONAL_PAGE_KEYS,
  OPTIONAL_PAGE_ROUTES,
  type OptionalPageKey,
} from '@northframe/content/site'
import {
  ChangelogPageView,
  LibraryPageView,
  LinksPageView,
  NowPageView,
  ProjectsPageView,
  ResourcesPageView,
} from '../../components/info-pages'
import { siteSettings } from '../../lib/site'
import { buildPageMetadata } from '../../lib/site-metadata'

export const dynamicParams = false

const PAGE_META: Record<OptionalPageKey, { eyebrow: string }> = {
  links: { eyebrow: 'FRIENDS / LINKS' },
  projects: { eyebrow: 'WORKS / PROJECTS' },
  now: { eyebrow: 'NOW / CURRENTLY' },
  library: { eyebrow: 'SHELF / READING & MEDIA' },
  resources: { eyebrow: 'RESOURCES / CURATED LINKS' },
  changelog: { eyebrow: 'CHANGELOG / SITE UPDATES' },
}

function resolveKey(segment: string): OptionalPageKey | null {
  return OPTIONAL_PAGE_KEYS.find((key) => OPTIONAL_PAGE_ROUTES[key] === `/${segment}`) ?? null
}

export function generateStaticParams() {
  const enabled = OPTIONAL_PAGE_KEYS
    .filter((key) => siteSettings.pages[key].enabled)
    .map((key) => ({ page: OPTIONAL_PAGE_ROUTES[key].slice(1) }))
  // Static export requires a non-empty parameter list; the placeholder renders
  // notFound() and no public navigation or sitemap entry points at it.
  return enabled.length > 0 ? enabled : [{ page: '_disabled' }]
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page: segment } = await params
  const key = resolveKey(segment)
  if (!key) return {}
  const page = siteSettings.pages[key]
  return buildPageMetadata(siteSettings, {
    title: page.title,
    ...(page.intro ? { description: page.intro } : {}),
    path: `${OPTIONAL_PAGE_ROUTES[key]}/`,
  })
}

export default async function OptionalPage({ params }: { params: Promise<{ page: string }> }) {
  const { page: segment } = await params
  const key = resolveKey(segment)
  if (!key || !siteSettings.pages[key].enabled) notFound()
  const page = siteSettings.pages[key]
  const meta = PAGE_META[key]
  let body: ReactNode
  switch (key) {
    case 'links':
      body = <LinksPageView page={siteSettings.pages.links} />
      break
    case 'projects':
      body = <ProjectsPageView page={siteSettings.pages.projects} />
      break
    case 'now':
      body = <NowPageView page={siteSettings.pages.now} />
      break
    case 'library':
      body = <LibraryPageView page={siteSettings.pages.library} />
      break
    case 'resources':
      body = <ResourcesPageView page={siteSettings.pages.resources} />
      break
    case 'changelog':
      body = <ChangelogPageView page={siteSettings.pages.changelog} />
      break
  }
  return (
    <div className="shell page-section info-page">
      <header className="page-header">
        <p className="eyebrow">{meta.eyebrow}</p>
        <h1>{page.title}</h1>
        {page.intro ? <p>{page.intro}</p> : null}
      </header>
      {body}
    </div>
  )
}
