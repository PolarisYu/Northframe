/** Build a public article URL from the configured public origin, never the admin host. */
export function publicPostUrl(publicOrigin: string | null | undefined, slug: string) {
  if (!publicOrigin) return null
  try {
    const origin = new URL(publicOrigin)
    if (origin.protocol !== 'https:' && origin.protocol !== 'http:') return null
    return new URL(`/post/${encodeURIComponent(slug)}/`, origin).href
  } catch {
    return null
  }
}
