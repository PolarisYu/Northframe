import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content/site'
import type { PublicMetadata } from '@northframe/content'
import {
  DEFAULT_SHARE_IMAGE_PATH,
  buildPageMetadata,
  buildPostMetadata,
  buildSiteMetadata,
  resolveShareImageUrl,
} from '../lib/site-metadata'
import {
  buildPostJsonLd,
  buildSiteJsonLd,
  serializeJsonLd,
} from '../lib/structured-data'

function samplePost(overrides: Partial<PublicMetadata> = {}): PublicMetadata {
  return {
    title: '测试文章标题',
    slug: 'test-post',
    summary: '测试文章摘要。',
    publishedAt: '2026-01-02T03:04:05.000Z',
    updatedAt: '2026-02-03T04:05:06.000Z',
    category: '测试分类',
    tags: ['硬件', '固件'],
    top: 0,
    template: 'metro-technical',
    visibility: 'public',
    ...overrides,
  }
}

test('SVG share images fall back to the next raster candidate and then the PNG default', () => {
  assert.equal(resolveShareImageUrl(['/media/cover.svg']), DEFAULT_SHARE_IMAGE_PATH)
  assert.equal(
    resolveShareImageUrl(['/media/cover.SVG?retina=1', 'https://cdn.example/social.webp']),
    'https://cdn.example/social.webp',
  )
  assert.equal(
    resolveShareImageUrl([null, '  ', '/media/cover.png#crop', undefined]),
    '/media/cover.png#crop',
  )
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.seo.image = '/media/social.svg'
  const metadata = buildSiteMetadata(settings, 'https://blog.example.com')
  assert.ok(JSON.stringify(metadata.openGraph).includes('/og-default.png'))
})

test('static pages emit canonical URLs, per-page Open Graph and optional noindex', () => {
  const home = buildPageMetadata(DEFAULT_SITE_SETTINGS, {
    title: DEFAULT_SITE_SETTINGS.identity.name,
    path: '/',
    absoluteTitle: true,
  })
  assert.deepEqual(home.title, { absolute: 'Polari_S_tation' })
  assert.deepEqual(home.alternates, { canonical: '/' })
  const homeGraph = home.openGraph
  assert.ok(homeGraph && !Array.isArray(homeGraph))
  assert.equal(homeGraph.url, '/')
  assert.equal(homeGraph.title, 'Polari_S_tation')
  assert.ok(JSON.stringify(homeGraph.images).includes(DEFAULT_SHARE_IMAGE_PATH))

  const search = buildPageMetadata(DEFAULT_SITE_SETTINGS, {
    title: '搜索',
    description: '只检索公开文章。',
    path: '/search/',
    noindex: true,
  })
  assert.equal(search.title, '搜索')
  assert.deepEqual(search.alternates, { canonical: '/search/' })
  assert.deepEqual(search.robots, { index: false, follow: true })
  const searchGraph = search.openGraph
  assert.ok(searchGraph && !Array.isArray(searchGraph))
  assert.equal(searchGraph.url, '/search/')
  assert.equal(searchGraph.title, '搜索 | Polari_S_tation')
  const searchTwitter = search.twitter
  assert.ok(searchTwitter && !Array.isArray(searchTwitter))
  const searchTwitterRecord = searchTwitter as Record<string, unknown>
  assert.equal(searchTwitterRecord.card, 'summary_large_image')
})

test('post metadata always has Open Graph/Twitter cards and falls back for SVG covers', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.seo.image = '/media/site-cover.webp'
  const withSvgCover = buildPostMetadata(settings, samplePost({ cover: '/media/logo.svg' }))
  assert.deepEqual(withSvgCover.alternates, { canonical: '/post/test-post/' })
  const graph = withSvgCover.openGraph
  assert.ok(graph && !Array.isArray(graph))
  const graphRecord = graph as Record<string, unknown>
  assert.equal(graphRecord.type, 'article')
  assert.equal(graphRecord.url, '/post/test-post/')
  assert.equal(graphRecord.title, '测试文章标题')
  assert.equal(graphRecord.publishedTime, '2026-01-02T03:04:05.000Z')
  assert.equal(graphRecord.modifiedTime, '2026-02-03T04:05:06.000Z')
  assert.deepEqual(graphRecord.tags, ['硬件', '固件'])
  assert.deepEqual(graphRecord.images, [{ url: '/media/site-cover.webp', alt: '测试文章标题' }])
  const twitter = withSvgCover.twitter
  assert.ok(twitter && !Array.isArray(twitter))
  const twitterRecord = twitter as Record<string, unknown>
  assert.equal(twitterRecord.card, 'summary_large_image')
  assert.deepEqual(twitterRecord.images, graphRecord.images)

  const fallback = buildPostMetadata(DEFAULT_SITE_SETTINGS, samplePost())
  assert.ok(JSON.stringify(fallback.openGraph?.images).includes(DEFAULT_SHARE_IMAGE_PATH))

  const unlisted = buildPostMetadata(settings, samplePost({ visibility: 'unlisted' }))
  assert.deepEqual(unlisted.robots, { index: false, follow: true })
})

test('site JSON-LD describes WebSite and Person with a safe author fallback', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.seo.author = 'Test Author'
  settings.social = [
    { label: 'GitHub', href: 'https://github.com/example', platform: 'github' },
    { label: 'Email', href: 'mailto:hello@example.com', platform: 'email' },
  ]
  const data = buildSiteJsonLd(settings, 'https://blog.example.com')
  const graph = data['@graph'] as Array<Record<string, unknown>>
  const website = graph.find((node) => node['@type'] === 'WebSite')
  const person = graph.find((node) => node['@type'] === 'Person')
  assert.ok(website)
  assert.ok(person)
  assert.equal(website.url, 'https://blog.example.com/')
  assert.equal(website.name, settings.identity.name)
  assert.equal(website.inLanguage, 'zh-CN')
  assert.equal(person.name, 'Test Author')
  assert.equal(person.url, 'https://blog.example.com/')
  assert.deepEqual(person.sameAs, ['https://github.com/example'])
})

test('post JSON-LD contains BlogPosting and BreadcrumbList with absolute URLs', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.seo.author = 'Test Author'
  const post = samplePost({ cover: '/media/icon.svg' })
  const data = buildPostJsonLd(post, settings, 'https://blog.example.com')
  const graph = data['@graph'] as Array<Record<string, unknown>>
  const article = graph.find((node) => node['@type'] === 'BlogPosting')
  const breadcrumb = graph.find((node) => node['@type'] === 'BreadcrumbList')
  assert.ok(article)
  assert.ok(breadcrumb)
  assert.equal(article.headline, post.title)
  assert.equal(article.description, post.summary)
  assert.equal(article.url, 'https://blog.example.com/post/test-post/')
  assert.equal(article.datePublished, '2026-01-02T03:04:05.000Z')
  assert.equal(article.dateModified, '2026-02-03T04:05:06.000Z')
  assert.equal(article.articleSection, '测试分类')
  assert.equal(article.keywords, '硬件, 固件')
  assert.deepEqual(article.image, ['https://blog.example.com/og-default.png'])
  assert.deepEqual(article.author, {
    '@type': 'Person',
    '@id': 'https://blog.example.com/#person',
    name: 'Test Author',
    url: 'https://blog.example.com/',
  })
  assert.deepEqual(article.publisher, article.author)
  const items = breadcrumb.itemListElement as Array<Record<string, unknown>>
  assert.deepEqual(items, [
    { '@type': 'ListItem', position: 1, name: '首页', item: 'https://blog.example.com/' },
    { '@type': 'ListItem', position: 2, name: post.title, item: 'https://blog.example.com/post/test-post/' },
  ])
})

test('JSON-LD serialization escapes script-breaking markup', () => {
  const serialized = serializeJsonLd({ headline: '</script><script>alert(1)</script>', note: '\u2028\u2029' })
  assert.equal(serialized.includes('</script>'), false)
  assert.equal(serialized.includes('<'), false)
  assert.equal(serialized.includes('\\u2028'), true)
  assert.equal(serialized.includes('\\u2029'), true)
  assert.deepEqual(JSON.parse(serialized), {
    headline: '</script><script>alert(1)</script>',
    note: '\u2028\u2029',
  })
})
