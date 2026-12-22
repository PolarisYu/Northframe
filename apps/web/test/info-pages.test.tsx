import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content/site'
import {
  AboutProfile,
  ChangelogPageView,
  LibraryPageView,
  LinksPageView,
  NowPageView,
  ProjectsPageView,
  ResourcesPageView,
} from '../components/info-pages'
import { SocialLinks, resolveSocialPlatform } from '../components/social-links'
import { navigationWithOptionalPages, optionalPageLinks } from '../lib/optional-pages'

test('social platform resolution prefers explicit type and infers common hosts', () => {
  assert.equal(resolveSocialPlatform('github', 'https://example.com'), 'github')
  assert.equal(resolveSocialPlatform('auto', 'https://github.com/example'), 'github')
  assert.equal(resolveSocialPlatform('auto', 'https://www.bilibili.com/video/1'), 'bilibili')
  assert.equal(resolveSocialPlatform('auto', 'https://space.bilibili.com/1'), 'bilibili')
  assert.equal(resolveSocialPlatform('auto', 'https://x.com/example'), 'x')
  assert.equal(resolveSocialPlatform('auto', 'https://twitter.com/example'), 'x')
  assert.equal(resolveSocialPlatform('auto', 'mailto:hello@example.com'), 'email')
  assert.equal(resolveSocialPlatform('auto', 'https://example.com/feed.xml'), 'rss')
  assert.equal(resolveSocialPlatform('auto', 'https://example.com/'), 'website')
})

test('about profile renders avatar, markdown bio and social logos', () => {
  const html = renderToStaticMarkup(
    <AboutProfile
      about={{
        avatar: '/media/ab/cd/avatar.webp',
        name: 'Test Author',
        tagline: 'Hello <world>',
        bio: '## Bio\n\nBuilt with **Northframe**.\n\n<script>alert(1)</script>',
      }}
      fallbackName="Fallback"
      social={[
        { label: 'GitHub', href: 'https://github.com/example', platform: 'github' },
        { label: 'Email', href: 'mailto:hello@example.com', platform: 'email' },
      ]}
    />,
  )
  assert.match(html, /alt="Test Author 的头像"/)
  assert.match(html, /src="\/media\/ab\/cd\/avatar\.webp"/)
  assert.match(html, /Hello &lt;world&gt;/)
  assert.match(html, /<h2 id="bio">Bio<\/h2>/)
  assert.match(html, /<strong>Northframe<\/strong>/)
  assert.match(html, /social-icon/)
  assert.match(html, /GitHub/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.ok(!html.includes('<script>alert(1)</script>'))
})

test('social links render accessible logos without remote scripts', () => {
  const html = renderToStaticMarkup(
    <SocialLinks links={[
      { label: 'Bilibili', href: 'https://space.bilibili.com/1', platform: 'bilibili' },
      { label: 'RSS', href: '/feed.xml', platform: 'rss' },
    ]} />,
  )
  assert.match(html, /aria-label="社交平台链接"/)
  assert.equal((html.match(/class="social-icon"/g) ?? []).length, 2)
  assert.match(html, /href="\/feed\.xml"/)
  assert.ok(!html.includes('target="_blank"'))
})

test('optional page views render their items and escape untrusted text', () => {
  const links = renderToStaticMarkup(
    <LinksPageView page={{
      enabled: true,
      title: '友链',
      intro: '',
      groups: [{
        name: '朋友',
        items: [{
          name: '<b>Friend</b>',
          url: 'https://example.com',
          avatar: '',
          description: 'Safe & sound',
          tags: ['tech'],
          rss: '',
        }],
      }],
    }} />,
  )
  assert.match(links, /&lt;b&gt;Friend&lt;\/b&gt;/)
  assert.match(links, /Safe &amp; sound/)
  assert.match(links, /rel="noopener noreferrer"/)

  const projects = renderToStaticMarkup(
    <ProjectsPageView page={{
      enabled: true,
      title: '项目',
      intro: '',
      items: [{
        name: 'Northframe',
        description: 'Blog engine',
        url: 'https://example.com',
        repo: 'https://github.com/example/repo',
        tags: ['typescript'],
        status: 'active',
        period: '2026',
      }],
    }} />,
  )
  assert.match(projects, /class="project-card"/)
  assert.match(projects, /源码/)

  const now = renderToStaticMarkup(
    <NowPageView page={{
      enabled: true,
      title: '近况',
      intro: '',
      updatedAt: '2026-12',
      sections: [{ heading: '正在做', body: 'First line.\n\nSecond line.' }],
    }} />,
  )
  assert.match(now, /更新于 2026-12/)
  assert.equal((now.match(/<p>First line\.<\/p>|<p>Second line\.<\/p>/g) ?? []).length, 2)

  const library = renderToStaticMarkup(
    <LibraryPageView page={{
      enabled: true,
      title: '书影音',
      intro: '',
      items: [{ title: 'Book', creator: 'Author', type: 'book', status: 'done', rating: '9/10', note: 'Good', cover: '', url: '' }],
    }} />,
  )
  assert.match(library, /class="library-card"/)
  assert.match(library, /9\/10/)

  const resources = renderToStaticMarkup(
    <ResourcesPageView page={{
      enabled: true,
      title: '资源',
      intro: '',
      groups: [{ name: '工具', items: [{ name: 'MDN', url: 'https://developer.mozilla.org', description: 'Docs', tags: ['web'] }] }],
    }} />,
  )
  assert.match(resources, /class="resource-card"/)
  assert.match(resources, /developer\.mozilla\.org/)

  const changelog = renderToStaticMarkup(
    <ChangelogPageView page={{
      enabled: true,
      title: '更新日志',
      intro: '',
      entries: [{ date: '2026-12-22', version: 'v0.1.0', title: 'Pages', body: 'Added pages.', tags: ['site'] }],
    }} />,
  )
  assert.match(changelog, /class="changelog-entry"/)
  assert.match(changelog, /v0\.1\.0/)
})

test('enabled optional pages join navigation and sitemap sources without duplicates', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  assert.deepEqual(optionalPageLinks(settings), [])
  assert.deepEqual(navigationWithOptionalPages(settings), settings.navigation)

  settings.pages.links.enabled = true
  settings.pages.links.title = '友链'
  settings.pages.projects.enabled = true
  settings.pages.projects.title = '作品'
  settings.navigation.push({ label: '友链', href: '/links' })
  assert.deepEqual(optionalPageLinks(settings).map((page) => page.href), ['/links', '/projects'])
  const nav = navigationWithOptionalPages(settings)
  assert.equal(nav.filter((item) => item.href === '/links').length, 1)
  assert.ok(nav.some((item) => item.label === '作品' && item.href === '/projects'))
})
