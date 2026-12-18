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
  // Optional for existing site.yaml files; missing sections fall back to the
  // built-in pixel Macintosh preset with its toggle button ready to click.
  dynamicBackground: dynamicBackgroundSchema.default(() => structuredClone(DEFAULT_DYNAMIC_BACKGROUND)),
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
  dynamicBackground: structuredClone(DEFAULT_DYNAMIC_BACKGROUND),
}
