import type { MetadataRoute } from 'next'
import { getListedPosts, site } from '../lib/content'
import { optionalPageLinks } from '../lib/optional-pages'
import { getPostUrl } from '../lib/routes'
import { siteSettings } from '../lib/site'

export const dynamic = 'force-static'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getListedPosts()
  return [
    { url: new URL('/', site.url).href, changeFrequency: 'weekly', priority: 1 },
    { url: new URL('/archive/', site.url).href, changeFrequency: 'weekly', priority: 0.8 },
    { url: new URL('/c/tools/', site.url).href, changeFrequency: 'monthly', priority: 0.6 },
    { url: new URL('/about/', site.url).href, changeFrequency: 'monthly', priority: 0.5 },
    { url: new URL('/guestbook/', site.url).href, changeFrequency: 'weekly', priority: 0.6 },
    ...optionalPageLinks(siteSettings).map((page) => ({
      url: new URL(`${page.href}/`, site.url).href,
      changeFrequency: 'monthly' as const,
      priority: 0.4,
    })),
    ...posts.map((post) => ({
      url: getPostUrl(post.metadata.slug, site.url),
      lastModified: new Date(post.metadata.updatedAt ?? post.metadata.publishedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
  ]
}
