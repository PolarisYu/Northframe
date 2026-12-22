import { z } from 'zod'

const text = (max: number) => z.string().trim().max(max)

const RESERVED_PATH_SEGMENTS = new Set(['admin', 'api', 'drafts', 'private', 'private-media', 'design'])
const SITE_URL_BASE = 'https://northframe.invalid'

function isRootRelative(value: string) {
  if (!value.startsWith('/') || value.startsWith('//') || /[\u0000-\u0020\\]/.test(value)) return false
  let parsed: URL
  try {
    parsed = new URL(value, SITE_URL_BASE)
  } catch {
    return false
  }
  // Protocol-relative or backslash-trick URLs resolve to another origin.
  if (parsed.origin !== SITE_URL_BASE) return false
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(parsed.pathname)
  } catch {
    return false
  }
  if (!decodedPath.startsWith('/') || decodedPath.startsWith('//') || /[\u0000-\u0020\\]/.test(decodedPath)) {
    return false
  }
  // Check both the normalized URL pathname and dot/empty segments before
  // normalization (for example "/%2e/admin" must not collapse to "/admin").
  const segments = decodedPath.split('/').slice(1)
  if (segments.some((segment) => segment === '.' || segment === '..')) return false
  if (segments.slice(0, -1).some((segment) => segment === '')) return false
  const first = (segments[0] ?? '').toLowerCase()
  if (RESERVED_PATH_SEGMENTS.has(first)) return false
  try {
    const rawDecoded = decodeURIComponent(value.split(/[?#]/, 1)[0] ?? '')
    if (rawDecoded.split('/').some((segment) => segment === '.' || segment === '..')) return false
  } catch {
    return false
  }
  return true
}

function isHttps(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function isSiteHref(value: string) {
  if (isRootRelative(value) || isHttps(value)) return true
  return /^mailto:[^\s@]+@[^\s@]+$/.test(value)
}

function isPublicHref(value: string) {
  return isRootRelative(value) || isHttps(value)
}

const MESSAGES = {
  siteHref: 'Use a root-relative path, HTTPS URL, or mailto address',
  publicHref: 'Use a public root-relative path or HTTPS URL',
}

/** Public image/asset URL; private-media URLs are deliberately not accepted. */
export const siteAssetSchema = z.string().trim().max(2048).refine(
  (value) => value === '' || isRootRelative(value) || isHttps(value),
  'Use a public root-relative path or an HTTPS URL',
)

const siteHrefSchema = z.string().trim().max(2048).refine(isSiteHref, MESSAGES.siteHref)
const publicHrefSchema = z.string().trim().max(2048).refine(isPublicHref, MESSAGES.publicHref)
const optionalPublicHrefSchema = z.union([z.literal(''), publicHrefSchema]).default('')

export const siteLinkSchema = z.object({
  label: text(60).pipe(z.string().min(1)),
  href: siteHrefSchema,
}).strict()

export const SOCIAL_PLATFORMS = [
  'auto',
  'website',
  'github',
  'x',
  'bilibili',
  'zhihu',
  'weibo',
  'youtube',
  'rss',
  'email',
  'telegram',
  'discord',
  'mastodon',
  'linkedin',
  'douyin',
  'xiaohongshu',
] as const

export type SocialPlatform = typeof SOCIAL_PLATFORMS[number]

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  auto: '自动识别',
  website: '个人网站',
  github: 'GitHub',
  x: 'X / Twitter',
  bilibili: '哔哩哔哩',
  zhihu: '知乎',
  weibo: '微博',
  youtube: 'YouTube',
  rss: 'RSS',
  email: '邮箱',
  telegram: 'Telegram',
  discord: 'Discord',
  mastodon: 'Mastodon',
  linkedin: 'LinkedIn',
  douyin: '抖音',
  xiaohongshu: '小红书',
}

export const socialLinkSchema = z.object({
  label: text(60).pipe(z.string().min(1)),
  href: siteHrefSchema,
  platform: z.enum(SOCIAL_PLATFORMS).default('auto'),
}).strict()

const navigationSchema = z.array(siteLinkSchema).max(12).superRefine((links, context) => {
  const seen = new Set<string>()
  links.forEach((link, index) => {
    const key = link.href.replace(/\/+$/, '') || '/'
    if (seen.has(key)) {
      context.addIssue({ code: 'custom', path: [index, 'href'], message: 'Duplicate navigation destination' })
    }
    seen.add(key)
  })
})

const socialListSchema = z.array(socialLinkSchema).max(12).superRefine((links, context) => {
  const seen = new Set<string>()
  links.forEach((link, index) => {
    const key = link.href.replace(/\/+$/, '') || '/'
    if (seen.has(key)) {
      context.addIssue({ code: 'custom', path: [index, 'href'], message: 'Duplicate social destination' })
    }
    seen.add(key)
  })
})

export const DYNAMIC_BACKGROUND_PRESETS = ['pixel-macintosh'] as const
export const DYNAMIC_BACKGROUND_PALETTES = ['grey', 'blue', 'mint', 'rose'] as const
export const DYNAMIC_BACKGROUND_TOGGLE_VARIANTS = ['macintosh', 'keycap', 'terminal', 'minimal'] as const

export const DEFAULT_DYNAMIC_BACKGROUND = {
  enabled: true,
  preset: 'pixel-macintosh' as const,
  palette: 'grey' as const,
  defaultOn: false,
  toggle: {
    variant: 'macintosh' as const,
    label: 'PIXEL BG',
  },
}

/**
 * Public dynamic-background interface. The schema is the single source of
 * truth for `content/site.yaml` and the admin settings form; new built-in
 * presets are added to DYNAMIC_BACKGROUND_PRESETS and the web preset registry.
 */
export const dynamicBackgroundSchema = z.object({
  enabled: z.boolean().default(true),
  preset: z.enum(DYNAMIC_BACKGROUND_PRESETS).default('pixel-macintosh'),
  palette: z.enum(DYNAMIC_BACKGROUND_PALETTES).default('grey'),
  defaultOn: z.boolean().default(false),
  toggle: z.object({
    variant: z.enum(DYNAMIC_BACKGROUND_TOGGLE_VARIANTS).default('macintosh'),
    label: text(24).pipe(z.string().min(1)).default('PIXEL BG'),
  }).strict().default({ variant: 'macintosh', label: 'PIXEL BG' }),
}).strict()

export type DynamicBackgroundSettings = z.infer<typeof dynamicBackgroundSchema>

const tagsSchema = z.array(text(30).pipe(z.string().min(1))).max(8).default([])
const optionalText = (max: number) => text(max).default('')

export const aboutSchema = z.object({
  avatar: siteAssetSchema.default(''),
  name: optionalText(80),
  tagline: optionalText(160),
  bio: optionalText(2000),
}).strict()

export type AboutSettings = z.infer<typeof aboutSchema>

export const DEFAULT_ABOUT_SETTINGS: AboutSettings = {
  avatar: '',
  name: '',
  tagline: '记录硬件、软件、摄影，以及把想法变成现实的过程。',
  bio: [
    '这里是 Polari_S_tation，一个用于长期保存项目、技术与生活记录的个人站点。',
    '',
    '## 为什么重新构建博客',
    '',
    'Northframe 把注意力放在三件事上：清晰的内容边界、可以迁移的数据，以及适合长期阅读的界面。功能数量排在它们后面。',
    '',
    '公开页面尽可能静态化；管理功能位于独立边界内；文章最终仍然是普通的 Markdown 文件。',
  ].join('\n'),
}

const linkGroupNameSchema = text(60).pipe(z.string().min(1))
const itemNameSchema = text(80).pipe(z.string().min(1))
const pageTitleSchema = text(80).pipe(z.string().min(1))

export const linksPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('友链'),
  intro: optionalText(300),
  groups: z.array(z.object({
    name: linkGroupNameSchema,
    items: z.array(z.object({
      name: itemNameSchema,
      url: publicHrefSchema,
      avatar: siteAssetSchema.default(''),
      description: optionalText(240),
      tags: tagsSchema,
      rss: optionalPublicHrefSchema,
    }).strict()).max(60).default([]),
  }).strict()).max(8).default([]),
}).strict()

export const projectsPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('项目'),
  intro: optionalText(300),
  items: z.array(z.object({
    name: itemNameSchema,
    description: optionalText(500),
    url: optionalPublicHrefSchema,
    repo: optionalPublicHrefSchema,
    tags: tagsSchema,
    status: z.enum(['active', 'maintained', 'archived', 'planned']).default('active'),
    period: optionalText(40),
  }).strict()).max(60).default([]),
}).strict()

export const nowPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('近况'),
  intro: optionalText(300),
  updatedAt: optionalText(40),
  sections: z.array(z.object({
    heading: itemNameSchema,
    body: text(1200).default(''),
  }).strict()).max(12).default([]),
}).strict()

export const libraryPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('书影音'),
  intro: optionalText(300),
  items: z.array(z.object({
    title: itemNameSchema,
    creator: optionalText(80),
    type: z.enum(['book', 'movie', 'music', 'other']).default('book'),
    status: z.enum(['planned', 'doing', 'done']).default('done'),
    rating: optionalText(20),
    note: optionalText(500),
    cover: siteAssetSchema.default(''),
    url: optionalPublicHrefSchema,
  }).strict()).max(100).default([]),
}).strict()

export const resourcesPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('资源导航'),
  intro: optionalText(300),
  groups: z.array(z.object({
    name: linkGroupNameSchema,
    items: z.array(z.object({
      name: itemNameSchema,
      url: publicHrefSchema,
      description: optionalText(240),
      tags: tagsSchema,
    }).strict()).max(60).default([]),
  }).strict()).max(8).default([]),
}).strict()

export const changelogPageSchema = z.object({
  enabled: z.boolean().default(false),
  title: pageTitleSchema.default('更新日志'),
  intro: optionalText(300),
  entries: z.array(z.object({
    date: optionalText(20),
    version: optionalText(40),
    title: itemNameSchema,
    body: text(1200).default(''),
    tags: tagsSchema,
  }).strict()).max(100).default([]),
}).strict()

export const optionalPagesSchema = z.object({
  links: linksPageSchema.default(() => ({ enabled: false, title: '友链', intro: '', groups: [] })),
  projects: projectsPageSchema.default(() => ({ enabled: false, title: '项目', intro: '', items: [] })),
  now: nowPageSchema.default(() => ({ enabled: false, title: '近况', intro: '', updatedAt: '', sections: [] })),
  library: libraryPageSchema.default(() => ({ enabled: false, title: '书影音', intro: '', items: [] })),
  resources: resourcesPageSchema.default(() => ({ enabled: false, title: '资源导航', intro: '', groups: [] })),
  changelog: changelogPageSchema.default(() => ({ enabled: false, title: '更新日志', intro: '', entries: [] })),
}).strict()

export type LinksPageSettings = z.infer<typeof linksPageSchema>
export type ProjectsPageSettings = z.infer<typeof projectsPageSchema>
export type NowPageSettings = z.infer<typeof nowPageSchema>
export type LibraryPageSettings = z.infer<typeof libraryPageSchema>
export type ResourcesPageSettings = z.infer<typeof resourcesPageSchema>
export type ChangelogPageSettings = z.infer<typeof changelogPageSchema>
export type OptionalPagesSettings = z.infer<typeof optionalPagesSchema>
export type OptionalPageKey = keyof OptionalPagesSettings

export const OPTIONAL_PAGE_ROUTES: Record<OptionalPageKey, string> = {
  links: '/links',
  projects: '/projects',
  now: '/now',
  library: '/library',
  resources: '/resources',
  changelog: '/changelog',
}

export const OPTIONAL_PAGE_KEYS: OptionalPageKey[] = [
  'links',
  'projects',
  'now',
  'library',
  'resources',
  'changelog',
]

export const DEFAULT_OPTIONAL_PAGES: OptionalPagesSettings = {
  links: { enabled: false, title: '友链', intro: '', groups: [] },
  projects: { enabled: false, title: '项目', intro: '', items: [] },
  now: { enabled: false, title: '近况', intro: '', updatedAt: '', sections: [] },
  library: { enabled: false, title: '书影音', intro: '', items: [] },
  resources: { enabled: false, title: '资源导航', intro: '', groups: [] },
  changelog: { enabled: false, title: '更新日志', intro: '', entries: [] },
}

export const siteSettingsSchema = z.object({
  identity: z.object({
    name: text(80).pipe(z.string().min(1)),
    description: text(300).pipe(z.string().min(1)),
    logo: siteAssetSchema.default(''),
    favicon: siteAssetSchema.default(''),
  }).strict(),
  navigation: navigationSchema,
  footer: z.object({
    text: text(300),
    credit: text(120),
    copyright: text(120),
    links: z.array(siteLinkSchema).max(12),
    icp: text(120),
  }).strict(),
  seo: z.object({
    titleTemplate: text(120).pipe(z.string().min(1)).refine(
      (value) => value.split('%s').length === 2,
      'Title template must contain exactly one %s',
    ),
    description: text(300),
    author: text(80).pipe(z.string().min(1)).default('Polaris'),
    image: siteAssetSchema.default(''),
  }).strict(),
  social: socialListSchema,
  appearance: z.object({
    accentColor: z.string().regex(/^#[a-fA-F0-9]{6}$/, 'Use a six-digit hex colour'),
    accentColorDark: z.string().regex(/^#[a-fA-F0-9]{6}$/, 'Use a six-digit hex colour'),
  }).strict(),
  analytics: z.object({
    // An identifier only, never an arbitrary script or HTML snippet.
    snippetId: z.string().trim().max(128).regex(/^[a-zA-Z0-9_.:-]*$/, 'Invalid analytics identifier'),
  }).strict(),
  // Optional sections are defaulted for existing site.yaml files.
  about: aboutSchema.default(() => structuredClone(DEFAULT_ABOUT_SETTINGS)),
  pages: optionalPagesSchema.default(() => structuredClone(DEFAULT_OPTIONAL_PAGES)),
  dynamicBackground: dynamicBackgroundSchema.default(() => structuredClone(DEFAULT_DYNAMIC_BACKGROUND)),
}).strict()

export type SiteSettings = z.infer<typeof siteSettingsSchema>
export type SiteLink = z.infer<typeof siteLinkSchema>
export type SocialLink = z.infer<typeof socialLinkSchema>

/** Used when content/site.yaml does not exist; matches the existing public site. */
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  identity: {
    name: 'Polari_S_tation',
    description: '记录硬件、软件、摄影，以及把想法变成现实的过程。',
    logo: '',
    favicon: '',
  },
  navigation: [
    { label: '首页', href: '/' },
    { label: '归档', href: '/archive' },
    { label: '工具', href: '/c/tools' },
    { label: '关于', href: '/about' },
    { label: '留言板', href: '/guestbook' },
  ],
  footer: {
    text: '把复杂留给构建，把简单留给阅读。',
    credit: 'Powered by Northframe',
    copyright: '© 2025–2026 Polaris',
    links: [],
    icp: '',
  },
  seo: {
    titleTemplate: '%s | Polari_S_tation',
    description: '记录硬件、软件、摄影，以及把想法变成现实的过程。',
    author: 'Polaris',
    image: '',
  },
  social: [],
  appearance: { accentColor: '#0078d4', accentColorDark: '#4cb5f5' },
  analytics: { snippetId: '' },
  about: structuredClone(DEFAULT_ABOUT_SETTINGS),
  pages: structuredClone(DEFAULT_OPTIONAL_PAGES),
  dynamicBackground: structuredClone(DEFAULT_DYNAMIC_BACKGROUND),
}
