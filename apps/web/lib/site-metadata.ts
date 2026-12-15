import type { Metadata } from 'next'
import type { PublicMetadata } from '@northframe/content'
import type { SiteSettings } from '@northframe/content/site'

export const DEFAULT_SHARE_IMAGE_PATH = '/og-default.png'
export const DEFAULT_SHARE_IMAGE_WIDTH = 1200
export const DEFAULT_SHARE_IMAGE_HEIGHT = 630

export interface ShareImage {
  url: string
  alt: string
  width?: number
  height?: number
}

export interface PageMetadataOptions {
  title: string
  description?: string
  path: string
  image?: string | null
  noindex?: boolean
  absoluteTitle?: boolean
}

export function isSvgAssetUrl(value: string) {
  try {
    const pathname = new URL(value, 'https://northframe.invalid').pathname
    return /\.svg$/i.test(pathname)
  } catch {
    return false
  }
}

/**
 * Social crawlers (X, WeChat, Discord, Facebook) generally cannot render SVG
 * share cards. Fall back through the candidate list and finally to the
 * committed 1200x630 PNG default.
 */
export function resolveShareImageUrl(candidates: Array<string | null | undefined>) {
  for (const candidate of candidates) {
    const value = candidate?.trim()
    if (value && !isSvgAssetUrl(value)) return value
  }
  return DEFAULT_SHARE_IMAGE_PATH
}

export function buildShareImage(url: string, alt: string): ShareImage {
  if (url === DEFAULT_SHARE_IMAGE_PATH) {
    return {
      url,
      alt,
      width: DEFAULT_SHARE_IMAGE_WIDTH,
      height: DEFAULT_SHARE_IMAGE_HEIGHT,
    }
  }
  return { url, alt }
}

export function buildSiteIcons(settings: SiteSettings): NonNullable<Metadata['icons']> {
  if (settings.identity.favicon) return { icon: settings.identity.favicon }
  return {
    icon: [
      { url: '/favicon.ico', sizes: 'any', type: 'image/x-icon' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  }
}

function siteDescription(settings: SiteSettings) {
  return settings.seo.description || settings.identity.description
}

function siteShareImage(settings: SiteSettings, description: string) {
  return buildShareImage(
    resolveShareImageUrl([settings.seo.image]),
    description || settings.identity.name,
  )
}

export function buildSiteMetadata(settings: SiteSettings, siteUrl: string): Metadata {
  const description = siteDescription(settings)
  const shareImage = siteShareImage(settings, description)
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: settings.identity.name,
      template: settings.seo.titleTemplate,
    },
    description,
    applicationName: settings.identity.name,
    robots: { index: true, follow: true },
    icons: buildSiteIcons(settings),
    openGraph: {
      type: 'website',
      url: '/',
      siteName: settings.identity.name,
      title: settings.identity.name,
      description,
      images: [shareImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: settings.identity.name,
      description,
      images: [shareImage],
    },
  }
}

export function buildPageMetadata(settings: SiteSettings, options: PageMetadataOptions): Metadata {
  const description = options.description?.trim() || siteDescription(settings)
  const socialTitle = options.absoluteTitle
    ? options.title
    : settings.seo.titleTemplate.replace('%s', options.title)
  const shareImage = buildShareImage(
    resolveShareImageUrl([options.image, settings.seo.image]),
    description || settings.identity.name,
  )
  return {
    title: options.absoluteTitle ? { absolute: options.title } : options.title,
    description,
    alternates: { canonical: options.path },
    ...(options.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: 'website',
      url: options.path,
      siteName: settings.identity.name,
      title: socialTitle,
      description,
      images: [shareImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [shareImage],
    },
  }
}

export function buildPostMetadata(settings: SiteSettings, post: PublicMetadata): Metadata {
  const path = `/post/${post.slug}/`
  const shareImage = buildShareImage(
    resolveShareImageUrl([post.cover, settings.seo.image]),
    post.title,
  )
  return {
    title: post.title,
    description: post.summary,
    alternates: { canonical: path },
    openGraph: {
      type: 'article',
      url: path,
      siteName: settings.identity.name,
      title: post.title,
      description: post.summary,
      images: [shareImage],
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      tags: post.tags,
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.summary,
      images: [shareImage],
    },
    robots: post.visibility === 'unlisted' ? { index: false, follow: true } : undefined,
  }
}
