/**
 * Choose the image shown on home/archive preview cards. An explicit front-matter
 * `cover` wins; otherwise the first usable image in the article body is used so
 * migrated posts keep the "opening photo" preview of the old blog. Fenced code,
 * off-site links and small inline icons are skipped.
 */

export interface PreviewImage {
  src: string
  alt: string
}

interface PreviewSource {
  metadata: { cover?: string | undefined; title: string }
  content: string
}

/** Anything narrower than this is an inline icon, not a preview photo. */
const MIN_PREVIEW_WIDTH = 400

function isSafeSrc(src: string) {
  return src.startsWith('/media/') || src.startsWith('https://')
}

/** Body images must be served by us; legacy remote links may be dead. */
function isLocalMedia(src: string) {
  return src.startsWith('/media/')
}

interface BodyImage {
  src: string
  alt: string
  /** Declared width attribute, when the source provides one. */
  width: number | null
}

function markdownImage(line: string): BodyImage | null {
  const match = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(line)
  if (!match) return null
  return { src: match[2] ?? '', alt: match[1] ?? '', width: null }
}

function htmlImage(line: string): BodyImage | null {
  const tag = /<img\b[^>]*>/i.exec(line)?.[0]
  if (!tag) return null
  const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
  if (!src) return null
  const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? ''
  const width = Number(/\bwidth\s*=\s*["']?(\d+)/i.exec(tag)?.[1] ?? Number.NaN)
  return { src, alt, width: Number.isFinite(width) ? width : null }
}

/** First usable Markdown or HTML image outside fenced code blocks. */
export function firstBodyImage(markdown: string): PreviewImage | null {
  let fence: string | null = null
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) {
        fence = marker
      } else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null
      }
      continue
    }
    if (fence) continue

    const candidate = markdownImage(line) ?? htmlImage(line)
    if (!candidate || !isLocalMedia(candidate.src)) continue
    if (candidate.width !== null && candidate.width < MIN_PREVIEW_WIDTH) continue
    return { src: candidate.src, alt: candidate.alt }
  }
  return null
}

export function previewImage(post: PreviewSource): PreviewImage | null {
  const cover = post.metadata.cover
  if (cover && isSafeSrc(cover)) return { src: cover, alt: post.metadata.title }
  const image = firstBodyImage(post.content)
  return image ? { src: image.src, alt: image.alt || post.metadata.title } : null
}
