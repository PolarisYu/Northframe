export function getPostPath(slug: string) {
  return `/post/${slug}/` as const
}

export function getPostUrl(slug: string, siteUrl: string) {
  return new URL(getPostPath(slug), siteUrl).href
}
