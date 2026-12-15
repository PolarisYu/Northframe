import { z } from 'zod'

const text = (max: number) => z.string().trim().max(max)

function isRootRelative(value: string) {
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return false
  }
  if (!decoded.startsWith('/') || decoded.startsWith('//') || /[\u0000-\u0020\\]/.test(decoded)) return false
  if (decoded.split('/').some((segment) => segment === '..')) return false
  const first = decoded.split('/')[1]?.toLowerCase() ?? ''
  return !['admin', 'api', 'drafts', 'private', 'private-media', 'design'].includes(first)
}

function isHttps(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

/** Public image/asset URL; private-media URLs are deliberately not accepted. */
export const siteAssetSchema = z.string().trim().max(2048).refine(
  (value) => value === '' || isRootRelative(value) || isHttps(value),
  'Use a public root-relative path or an HTTPS URL',
)

export const siteLinkSchema = z.object({
  label: text(60).pipe(z.string().min(1)),
  href: z.string().trim().max(2048).refine((value) => {
    if (isRootRelative(value) || isHttps(value)) return true
    return /^mailto:[^\s@]+@[^\s@]+$/.test(value)
  }, 'Use a root-relative path, HTTPS URL, or mailto address'),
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
  social: z.array(siteLinkSchema).max(12),
  appearance: z.object({
    accentColor: z.string().regex(/^#[a-fA-F0-9]{6}$/, 'Use a six-digit hex colour'),
    accentColorDark: z.string().regex(/^#[a-fA-F0-9]{6}$/, 'Use a six-digit hex colour'),
  }).strict(),
  analytics: z.object({
    // An identifier only, never an arbitrary script or HTML snippet.
    snippetId: z.string().trim().max(128).regex(/^[a-zA-Z0-9_.:-]*$/, 'Invalid analytics identifier'),
  }).strict(),
}).strict()

export type SiteSettings = z.infer<typeof siteSettingsSchema>
export type SiteLink = z.infer<typeof siteLinkSchema>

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
}
