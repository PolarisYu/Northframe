import type { Metadata } from 'next'
import type { SiteSettings } from '@northframe/content/site'

export function buildSiteMetadata(settings: SiteSettings, siteUrl: string): Metadata {
  const description = settings.seo.description || settings.identity.description
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: settings.identity.name,
      template: settings.seo.titleTemplate,
    },
    description,
    applicationName: settings.identity.name,
    robots: { index: true, follow: true },
    icons: settings.identity.favicon ? { icon: settings.identity.favicon } : undefined,
    openGraph: settings.seo.image ? {
      type: 'website',
      siteName: settings.identity.name,
      title: settings.identity.name,
      description,
      images: [settings.seo.image],
    } : undefined,
    twitter: settings.seo.image ? {
      card: 'summary_large_image',
      title: settings.identity.name,
      description,
      images: [settings.seo.image],
    } : undefined,
  }
}
