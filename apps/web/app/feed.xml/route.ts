import { getListedPosts } from '../../lib/content'
import { site, siteSettings } from '../../lib/site'
import { getPostUrl } from '../../lib/routes'

export const dynamic = 'force-static'

function xml(value: string) {
  return value.replace(/[<>&'\"]/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[character] ?? character)
}

export async function GET() {
  const posts = await getListedPosts()
  const items = posts.map((post) => `
    <item>
      <title>${xml(post.metadata.title)}</title>
      <link>${xml(getPostUrl(post.metadata.slug, site.url))}</link>
      <guid>${xml(getPostUrl(post.metadata.slug, site.url))}</guid>
      <pubDate>${new Date(post.metadata.publishedAt).toUTCString()}</pubDate>
      <description>${xml(post.metadata.summary)}</description>
    </item>`).join('')

  const feed = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0">
    <channel>
      <title>${xml(site.name)}</title>
      <link>${xml(site.url)}</link>
      <description>${xml(siteSettings.seo.description || site.description)}</description>
      <language>zh-CN</language>${items}
    </channel>
  </rss>`

  return new Response(feed, {
    headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
  })
}
