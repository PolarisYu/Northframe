import type { PublicMetadata } from '@northframe/content'
import type { SiteSettings } from '@northframe/content/site'
import { resolveShareImageUrl } from './site-metadata'

type JsonLdNode = Record<string, unknown>

function absoluteUrl(siteUrl: string, path: string) {
  return new URL(path, siteUrl).href
}

function siteRoot(siteUrl: string) {
  return absoluteUrl(siteUrl, '/')
}

function siteDescription(settings: SiteSettings) {
  return settings.seo.description || settings.identity.description
}

function personNode(settings: SiteSettings, siteUrl: string): JsonLdNode {
  const root = siteRoot(siteUrl)
  const sameAs = settings.social
    .map((item) => item.href)
    .filter((href) => /^https:\/\//i.test(href))
  return {
    '@type': 'Person',
    '@id': `${root}#person`,
    name: settings.seo.author,
    url: root,
    ...(sameAs.length > 0 ? { sameAs } : {}),
  }
}

export function buildSiteJsonLd(settings: SiteSettings, siteUrl: string) {
  const root = siteRoot(siteUrl)
  const websiteId = `${root}#website`
  const personId = `${root}#person`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: root,
        name: settings.identity.name,
        description: siteDescription(settings),
        inLanguage: 'zh-CN',
        publisher: { '@id': personId },
      },
      personNode(settings, siteUrl),
    ],
  }
}

export function buildPostJsonLd(post: PublicMetadata, settings: SiteSettings, siteUrl: string) {
  const root = siteRoot(siteUrl)
  const postUrl = absoluteUrl(siteUrl, `/post/${post.slug}/`)
  const personId = `${root}#person`
  const websiteId = `${root}#website`
  const shareImage = new URL(
    resolveShareImageUrl([post.cover, settings.seo.image]),
    siteUrl,
  ).href
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        '@id': `${postUrl}#article`,
        isPartOf: { '@id': websiteId },
        mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl },
        url: postUrl,
        headline: post.title,
        description: post.summary,
        image: [shareImage],
        datePublished: post.publishedAt,
        dateModified: post.updatedAt ?? post.publishedAt,
        author: { '@type': 'Person', '@id': personId, name: settings.seo.author, url: root },
        publisher: { '@type': 'Person', '@id': personId, name: settings.seo.author, url: root },
        inLanguage: 'zh-CN',
        articleSection: post.category,
        ...(post.tags.length > 0 ? { keywords: post.tags.join(', ') } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${postUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: root },
          { '@type': 'ListItem', position: 2, name: post.title, item: postUrl },
        ],
      },
    ],
  }
}

/**
 * JSON.stringify without the script-breaking `</script>` sequence. U+2028 and
 * U+2029 are escaped as well for older JavaScript parsers.
 */
export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}
