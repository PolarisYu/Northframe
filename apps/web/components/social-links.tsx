import type { ReactNode } from 'react'
import type { SocialLink, SocialPlatform } from '@northframe/content/site'

export type ResolvedSocialPlatform = Exclude<SocialPlatform, 'auto'>

const HOST_PLATFORM: Array<[RegExp, ResolvedSocialPlatform]> = [
  [/(^|\.)github\.com$/, 'github'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(bilibili\.com|b23\.tv)$/, 'bilibili'],
  [/(^|\.)zhihu\.com$/, 'zhihu'],
  [/(^|\.)(weibo\.com|weibo\.cn)$/, 'weibo'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(t\.me|telegram\.me)$/, 'telegram'],
  [/(^|\.)(discord\.gg|discord\.com)$/, 'discord'],
  [/(^|\.)linkedin\.com$/, 'linkedin'],
  [/(^|\.)(douyin\.com|iesdouyin\.com)$/, 'douyin'],
  [/(^|\.)(xiaohongshu\.com|xhslink\.com)$/, 'xiaohongshu'],
]

export function resolveSocialPlatform(platform: SocialPlatform, href: string): ResolvedSocialPlatform {
  if (platform !== 'auto') return platform
  if (/^mailto:/i.test(href)) return 'email'
  if (/(^|\/)(?:rss|feed|atom)(?:\.xml)?\/?$/i.test(href)) return 'rss'
  try {
    const host = new URL(href, 'https://northframe.invalid').hostname.toLowerCase().replace(/^www\./, '')
    for (const [pattern, resolved] of HOST_PLATFORM) {
      if (pattern.test(host)) return resolved
    }
  } catch {
    // Fall through to the generic website mark.
  }
  return 'website'
}

function BrandGlyph({ children }: { children: ReactNode }) {
  return (
    <svg
      className="social-icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function SocialIcon({ platform }: { platform: ResolvedSocialPlatform }) {
  switch (platform) {
    case 'github':
      return (
        <BrandGlyph>
          <path
            fill="currentColor"
            d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.4.8-1.7-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.3v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .3Z"
          />
        </BrandGlyph>
      )
    case 'x':
      return (
        <BrandGlyph>
          <path
            fill="currentColor"
            d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.2 22H3l7.3-8.4L2.5 2h6.4l4.5 5.9L18.9 2Zm-1.1 18h1.7L7.3 3.9H5.5L17.8 20Z"
          />
        </BrandGlyph>
      )
    case 'bilibili':
      return (
        <BrandGlyph>
          <rect x="3" y="6.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <path d="M7 6.5 5 3.8M17 6.5l2-2.7M8 11.5v3M16 11.5v3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'zhihu':
      return (
        <BrandGlyph>
          <rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" />
          <text x="12" y="16.2" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--page)">知</text>
        </BrandGlyph>
      )
    case 'weibo':
      return (
        <BrandGlyph>
          <path d="M9.5 9.2c3.7-.8 7.1 1.1 7.4 4 .2 2.5-2.4 5-6.4 5.4-3.9.4-7-1.4-6.8-4 .1-1.4.9-2.8 2.3-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <ellipse cx="9" cy="14.2" rx="2.1" ry="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8.4" cy="14.3" r="0.75" fill="currentColor" />
          <path d="M16.5 8.2c2 .3 3.4 1.7 3.6 3.7M16.8 5.1c3.1.4 5.3 2.8 5.5 5.9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'youtube':
      return (
        <BrandGlyph>
          <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.8 4.8 12 4.8 12 4.8s-5.8 0-7.6.4a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.8.4 7.6.4 7.6.4s5.8 0 7.6-.4a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8Z" fill="currentColor" />
          <path d="m10 15 5-3-5-3v6Z" fill="var(--page)" />
        </BrandGlyph>
      )
    case 'rss':
      return (
        <BrandGlyph>
          <circle cx="6" cy="18" r="2" fill="currentColor" />
          <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'email':
      return (
        <BrandGlyph>
          <rect x="3" y="5" width="18" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <path d="m3.8 6.2 8.2 6.5 8.2-6.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
        </BrandGlyph>
      )
    case 'telegram':
      return (
        <BrandGlyph>
          <path d="M21 4 3 11l6 2 2 6 4-5 4 3 2-13Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="m9 13 6-5.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'discord':
      return (
        <BrandGlyph>
          <path d="M7 5.5c3-1.1 7-1.1 10 0 2 2.5 2.5 6.5 1.5 9.5-1.5 2-4 3-4 3l-1-1.5c-1 .3-2 .3-3 0L9.5 18s-2.5-1-4-3C4.5 12 5 8 7 5.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="9.2" cy="12" r="1.2" fill="currentColor" />
          <circle cx="14.8" cy="12" r="1.2" fill="currentColor" />
        </BrandGlyph>
      )
    case 'mastodon':
      return (
        <BrandGlyph>
          <rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor" />
          <text x="12" y="16.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--page)">m</text>
        </BrandGlyph>
      )
    case 'linkedin':
      return (
        <BrandGlyph>
          <rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor" />
          <path d="M7.5 10v7M7.5 7.2v.1M11 17v-4.2a2.2 2.2 0 0 1 4.4 0V17M11 10v7" fill="none" stroke="var(--page)" strokeWidth="1.9" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'douyin':
      return (
        <BrandGlyph>
          <path d="M14 4v10.5a4 4 0 1 1-3-3.87M14 4c.6 2.5 2.2 4.1 4.5 4.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </BrandGlyph>
      )
    case 'xiaohongshu':
      return (
        <BrandGlyph>
          <rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" />
          <text x="12" y="16.2" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--page)">红</text>
        </BrandGlyph>
      )
    case 'website':
    default:
      return (
        <BrandGlyph>
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <ellipse cx="12" cy="12" rx="4" ry="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3 12h18" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </BrandGlyph>
      )
  }
}

export function SocialLinks({ links }: { links: SocialLink[] }) {
  if (links.length === 0) return null
  return (
    <nav className="social-links" aria-label="社交平台链接">
      {links.map((link, index) => {
        const platform = resolveSocialPlatform(link.platform, link.href)
        const external = /^https:\/\//i.test(link.href)
        return (
          <a
            key={`${index}-${link.href}`}
            className="social-link"
            href={link.href}
            {...(external ? { rel: 'noopener noreferrer' } : {})}
          >
            <SocialIcon platform={platform} />
            <span>{link.label}</span>
          </a>
        )
      })}
    </nav>
  )
}
