import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SITE_SETTINGS, siteSettingsSchema } from '../src/site'

test('default site settings satisfy the public schema', () => {
  assert.deepEqual(siteSettingsSchema.parse(DEFAULT_SITE_SETTINGS), DEFAULT_SITE_SETTINGS)
})

test('defaults preserve the existing public site byte-for-byte', () => {
  assert.equal(DEFAULT_SITE_SETTINGS.identity.name, 'Polari_S_tation')
  assert.equal(DEFAULT_SITE_SETTINGS.identity.description, '记录硬件、软件、摄影，以及把想法变成现实的过程。')
  assert.deepEqual(DEFAULT_SITE_SETTINGS.navigation, [
    { label: '首页', href: '/' },
    { label: '归档', href: '/archive' },
    { label: '工具', href: '/c/tools' },
    { label: '关于', href: '/about' },
    { label: '留言板', href: '/guestbook' },
  ])
  assert.equal(DEFAULT_SITE_SETTINGS.footer.text, '把复杂留给构建，把简单留给阅读。')
  assert.equal(DEFAULT_SITE_SETTINGS.footer.credit, 'Powered by Northframe')
  assert.equal(DEFAULT_SITE_SETTINGS.footer.copyright, '© 2025–2026 Polaris')
  assert.equal(DEFAULT_SITE_SETTINGS.seo.titleTemplate, '%s | Polari_S_tation')
  assert.equal(DEFAULT_SITE_SETTINGS.appearance.accentColor, '#0078d4')
  assert.equal(DEFAULT_SITE_SETTINGS.appearance.accentColorDark, '#4cb5f5')
})

test('site settings reject unknown fields, unsafe links and arbitrary analytics markup', () => {
  assert.equal(siteSettingsSchema.safeParse({ ...DEFAULT_SITE_SETTINGS, extra: true }).success, false)
  const javascriptLink = structuredClone(DEFAULT_SITE_SETTINGS)
  javascriptLink.navigation[0]!.href = 'javascript:alert(1)'
  assert.equal(siteSettingsSchema.safeParse(javascriptLink).success, false)
  const protocolRelative = structuredClone(DEFAULT_SITE_SETTINGS)
  protocolRelative.identity.logo = '//evil.example/logo.png'
  assert.equal(siteSettingsSchema.safeParse(protocolRelative).success, false)
  const markup = structuredClone(DEFAULT_SITE_SETTINGS)
  markup.analytics.snippetId = '<script>alert(1)</script>'
  assert.equal(siteSettingsSchema.safeParse(markup).success, false)
})

test('settings allow public assets, HTTPS and mailto links', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.identity.logo = '/media/ab/cd/logo.webp'
  settings.identity.favicon = '/favicon.ico'
  settings.social = [
    { label: 'GitHub', href: 'https://github.com/example', platform: 'github' },
    { label: 'Email', href: 'mailto:hello@example.com', platform: 'email' },
  ]
  assert.equal(siteSettingsSchema.safeParse(settings).success, true)
})

test('title template and accent colour are constrained', () => {
  const badTitle = structuredClone(DEFAULT_SITE_SETTINGS)
  badTitle.seo.titleTemplate = 'No placeholder'
  assert.equal(siteSettingsSchema.safeParse(badTitle).success, false)
  const twoTitles = structuredClone(DEFAULT_SITE_SETTINGS)
  twoTitles.seo.titleTemplate = '%s | %s'
  assert.equal(siteSettingsSchema.safeParse(twoTitles).success, false)
  const badColour = structuredClone(DEFAULT_SITE_SETTINGS)
  badColour.appearance.accentColor = 'red; background: url(https://evil.example)'
  assert.equal(siteSettingsSchema.safeParse(badColour).success, false)
  const badDarkColour = structuredClone(DEFAULT_SITE_SETTINGS)
  badDarkColour.appearance.accentColorDark = 'transparent'
  assert.equal(siteSettingsSchema.safeParse(badDarkColour).success, false)
})

test('navigation rejects reserved paths and duplicate destinations', () => {
  for (const href of [
    '/admin',
    '/api/v1/views',
    '/private/secret',
    '/design',
    '/media/%2e%2e/private',
    '/%2e/admin',
    '/./admin',
    '/safe/../admin',
    '/%2f%2fadmin',
    '/admin%2f',
    '/%5cadmin',
  ]) {
    const settings = structuredClone(DEFAULT_SITE_SETTINGS)
    settings.navigation[0]!.href = href
    assert.equal(siteSettingsSchema.safeParse(settings).success, false, href)
  }
  const duplicate = structuredClone(DEFAULT_SITE_SETTINGS)
  duplicate.navigation[1]!.href = '/'
  assert.equal(siteSettingsSchema.safeParse(duplicate).success, false)
  const safePath = structuredClone(DEFAULT_SITE_SETTINGS)
  safePath.navigation[0]!.href = '/posts/'
  assert.equal(siteSettingsSchema.safeParse(safePath).success, true)
})

test('analytics identifiers accept UUIDs but never markup', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.analytics.snippetId = '123e4567-e89b-42d3-a456-426614174000'
  assert.equal(siteSettingsSchema.safeParse(settings).success, true)
  settings.analytics.snippetId = 'id" onload="alert(1)'
  assert.equal(siteSettingsSchema.safeParse(settings).success, false)
})

test('dynamic background defaults to the built-in pixel Macintosh preset', () => {
  assert.deepEqual(DEFAULT_SITE_SETTINGS.dynamicBackground, {
    enabled: true,
    preset: 'pixel-macintosh',
    palette: 'grey',
    defaultOn: false,
    toggle: { variant: 'macintosh', label: 'PIXEL BG' },
  })
  const legacy = structuredClone(DEFAULT_SITE_SETTINGS) as Partial<typeof DEFAULT_SITE_SETTINGS>
  delete legacy.dynamicBackground
  const parsed = siteSettingsSchema.parse(legacy)
  assert.deepEqual(parsed.dynamicBackground, DEFAULT_SITE_SETTINGS.dynamicBackground)
})

test('dynamic background accepts the public customization interface and rejects unknown values', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.dynamicBackground = {
    enabled: false,
    preset: 'pixel-macintosh',
    palette: 'blue',
    defaultOn: true,
    toggle: { variant: 'terminal', label: '像素背景' },
  }
  assert.equal(siteSettingsSchema.safeParse(settings).success, true)

  const badPreset = structuredClone(DEFAULT_SITE_SETTINGS)
  badPreset.dynamicBackground.preset = 'unknown-preset' as typeof badPreset.dynamicBackground.preset
  assert.equal(siteSettingsSchema.safeParse(badPreset).success, false)

  const badPalette = structuredClone(DEFAULT_SITE_SETTINGS)
  badPalette.dynamicBackground.palette = 'neon' as typeof badPalette.dynamicBackground.palette
  assert.equal(siteSettingsSchema.safeParse(badPalette).success, false)

  const emptyLabel = structuredClone(DEFAULT_SITE_SETTINGS)
  emptyLabel.dynamicBackground.toggle.label = ''
  assert.equal(siteSettingsSchema.safeParse(emptyLabel).success, false)

  const longLabel = structuredClone(DEFAULT_SITE_SETTINGS)
  longLabel.dynamicBackground.toggle.label = 'x'.repeat(25)
  assert.equal(siteSettingsSchema.safeParse(longLabel).success, false)

  const unknownField = structuredClone(DEFAULT_SITE_SETTINGS) as typeof DEFAULT_SITE_SETTINGS & { dynamicBackground: Record<string, unknown> }
  unknownField.dynamicBackground.extra = true
  assert.equal(siteSettingsSchema.safeParse(unknownField).success, false)
})

test('about and optional pages default safely for legacy settings', () => {
  const legacy = structuredClone(DEFAULT_SITE_SETTINGS) as Partial<typeof DEFAULT_SITE_SETTINGS>
  delete legacy.about
  delete legacy.pages
  const parsed = siteSettingsSchema.parse(legacy)
  assert.deepEqual(parsed.about, DEFAULT_SITE_SETTINGS.about)
  assert.deepEqual(parsed.pages, DEFAULT_SITE_SETTINGS.pages)
  assert.equal(parsed.pages.links.enabled, false)
  assert.equal(parsed.pages.projects.enabled, false)
  assert.equal(parsed.pages.now.enabled, false)
  assert.equal(parsed.pages.library.enabled, false)
  assert.equal(parsed.pages.resources.enabled, false)
  assert.equal(parsed.pages.changelog.enabled, false)
})

test('about, social platforms and optional pages validate content safely', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.about = {
    avatar: 'https://example.com/avatar.webp',
    name: 'Polaris',
    tagline: 'A personal site',
    bio: '## About\n\nHello **world**.',
  }
  settings.social = [{ label: 'GitHub', href: 'https://github.com/example', platform: 'github' }]
  settings.pages.links = {
    enabled: true,
    title: '友链',
    intro: 'Friends',
    groups: [{
      name: '朋友',
      items: [{ name: 'Example', url: 'https://example.com', avatar: '/media/ab/cd/avatar.webp', description: 'Demo', tags: ['tech'], rss: 'https://example.com/feed.xml' }],
    }],
  }
  settings.pages.projects = {
    enabled: true,
    title: '项目',
    intro: 'Works',
    items: [{ name: 'Northframe', description: 'Blog engine', url: 'https://example.com', repo: 'https://github.com/example/repo', tags: ['typescript'], status: 'active', period: '2026' }],
  }
  settings.pages.now = {
    enabled: true,
    title: '近况',
    intro: 'Currently',
    updatedAt: '2026-12',
    sections: [{ heading: '正在做', body: 'Building Northframe.' }],
  }
  settings.pages.library = {
    enabled: true,
    title: '书影音',
    intro: 'Shelf',
    items: [{ title: 'Book', creator: 'Author', type: 'book', status: 'done', rating: '9/10', note: 'Good', cover: '', url: '' }],
  }
  settings.pages.resources = {
    enabled: true,
    title: '资源',
    intro: 'Links',
    groups: [{ name: '工具', items: [{ name: 'MDN', url: 'https://developer.mozilla.org', description: 'Docs', tags: ['web'] }] }],
  }
  settings.pages.changelog = {
    enabled: true,
    title: '更新日志',
    intro: 'Changes',
    entries: [{ date: '2026-12-22', version: 'v0.1.0', title: 'Pages', body: 'Added optional pages.', tags: ['site'] }],
  }
  const parsed = siteSettingsSchema.safeParse(settings)
  assert.equal(parsed.success, true)

  const badUrl = structuredClone(settings)
  badUrl.pages.links.groups[0]!.items[0]!.url = 'javascript:alert(1)'
  assert.equal(siteSettingsSchema.safeParse(badUrl).success, false)

  const badAvatar = structuredClone(settings)
  badAvatar.about.avatar = '//evil.example/avatar.png'
  assert.equal(siteSettingsSchema.safeParse(badAvatar).success, false)

  const badPlatform = structuredClone(settings)
  badPlatform.social[0]!.platform = 'unknown' as typeof settings.social[number]['platform']
  assert.equal(siteSettingsSchema.safeParse(badPlatform).success, false)

  const duplicateSocial = structuredClone(settings)
  duplicateSocial.social.push({ label: 'GitHub again', href: 'https://github.com/example', platform: 'auto' })
  assert.equal(siteSettingsSchema.safeParse(duplicateSocial).success, false)
})
