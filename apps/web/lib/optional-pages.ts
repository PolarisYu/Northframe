import {
  OPTIONAL_PAGE_KEYS,
  OPTIONAL_PAGE_ROUTES,
  type OptionalPageKey,
  type SiteLink,
  type SiteSettings,
} from '@northframe/content/site'

export interface OptionalPageLink {
  key: OptionalPageKey
  label: string
  href: string
}

export function optionalPageLinks(settings: SiteSettings): OptionalPageLink[] {
  return OPTIONAL_PAGE_KEYS
    .filter((key) => settings.pages[key].enabled)
    .map((key) => ({
      key,
      label: settings.pages[key].title,
      href: OPTIONAL_PAGE_ROUTES[key],
    }))
}

export function navigationWithOptionalPages(settings: SiteSettings): SiteLink[] {
  const seen = new Set(settings.navigation.map((item) => item.href.replace(/\/+$/, '') || '/'))
  const optional = optionalPageLinks(settings)
    .filter((item) => !seen.has(item.href.replace(/\/+$/, '') || '/'))
    .map((item) => ({ label: item.label, href: item.href }))
  return [...settings.navigation, ...optional]
}
