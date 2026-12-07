/**
 * Explicit `:::` container directives for Northframe Markdown.
 *
 * Only the names below are recognised; anything else stays literal Markdown
 * text so unknown syntax is never silently reinterpreted. Parsing is block
 * level and fence-aware: directives inside fenced code blocks are ignored.
 */

export const CALLOUT_NAMES = ['tip', 'note', 'info', 'warning', 'danger', 'success'] as const
export type CalloutName = (typeof CALLOUT_NAMES)[number]

export const DIRECTIVE_NAMES = [...CALLOUT_NAMES, 'details', 'gallery'] as const
export type DirectiveName = (typeof DIRECTIVE_NAMES)[number]

export type MarkdownSegment =
  | { kind: 'markdown'; content: string }
  | { kind: 'directive'; name: DirectiveName; title: string; content: string }

export interface GalleryItem {
  src: string
  alt: string
  caption: string
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/
const CLOSE_RE = /^ {0,3}:::[ \t]*$/
const OPEN_RE = /^ {0,3}:::/

/** A backtick opening fence's info string cannot itself contain a backtick. */
function openingFence(line: string) {
  const match = FENCE_RE.exec(line)
  if (!match) return null
  const marker = match[1] ?? ''
  const info = match[2] ?? ''
  if (marker[0] === '`' && info.includes('`')) return null
  return marker
}

/** Closing fences may only have whitespace after a sufficiently long marker. */
function closesFence(line: string, fence: string) {
  const match = FENCE_RE.exec(line)
  if (!match) return false
  const marker = match[1] ?? ''
  const rest = match[2] ?? ''
  return marker[0] === fence[0] && marker.length >= fence.length && /^[ \t]*$/.test(rest)
}

function parseOpen(line: string): { name: string; title: string } | null {
  if (!OPEN_RE.test(line)) return null
  const rest = line.replace(OPEN_RE, '').trim()
  if (!rest) return null
  const [name = '', ...titleParts] = rest.split(/\s+/)
  return { name: name.toLowerCase(), title: titleParts.join(' ') }
}

export function parseDirectives(source: string): MarkdownSegment[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const segments: MarkdownSegment[] = []
  let pending: string[] = []
  let fence: string | null = null

  function flushMarkdown() {
    if (pending.length === 0) return
    segments.push({ kind: 'markdown', content: pending.join('\n') })
    pending = []
  }

  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''

    if (fence) {
      pending.push(line)
      if (closesFence(line, fence)) fence = null
      index += 1
      continue
    }
    const marker = openingFence(line)
    if (marker) {
      fence = marker
      pending.push(line)
      index += 1
      continue
    }

    const open = parseOpen(line)
    if (!open || !(DIRECTIVE_NAMES as readonly string[]).includes(open.name)) {
      pending.push(line)
      index += 1
      continue
    }

    // Find the closing marker, skipping any fenced block inside the container.
    let closing = -1
    let innerFence: string | null = null
    for (let scan = index + 1; scan < lines.length; scan += 1) {
      const candidate = lines[scan] ?? ''
      const scanMarker = openingFence(candidate)
      if (innerFence) {
        if (closesFence(candidate, innerFence)) innerFence = null
        continue
      }
      if (scanMarker) {
        innerFence = scanMarker
        continue
      }
      if (CLOSE_RE.test(candidate)) {
        closing = scan
        break
      }
    }

    if (closing === -1) {
      // Unclosed directive: leave it as literal text rather than swallowing the document.
      pending.push(line)
      index += 1
      continue
    }

    flushMarkdown()
    segments.push({
      kind: 'directive',
      name: open.name as DirectiveName,
      title: open.title,
      content: lines.slice(index + 1, closing).join('\n'),
    })
    index = closing + 1
  }

  flushMarkdown()
  return segments
}

/** Only local media and https images are accepted inside gallery blocks. */
export function isSafeImageSource(source: string) {
  const trimmed = source.trim()
  if (trimmed.length === 0 || trimmed.length > 2048) return false
  if (trimmed.startsWith('//') || trimmed.startsWith('data:')) return false
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) return false
  return (
    trimmed.startsWith('/media/') ||
    trimmed.startsWith('/private-media/') ||
    trimmed.startsWith('/') ||
    lower.startsWith('https://')
  )
}

const IMAGE_RE = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)$/

function stripEmphasis(value: string) {
  return value.replace(/^[*_]+|[*_]+$/g, '').trim()
}

/**
 * Gallery content is one image per line, with an optional Markdown title used
 * as a caption. A non-image line becomes the caption of the previous image.
 */
export function parseGallery(content: string): GalleryItem[] {
  const items: GalleryItem[] = []
  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const match = IMAGE_RE.exec(line)
    if (match) {
      const [, alt = '', src = '', title] = match
      if (!isSafeImageSource(src)) continue
      items.push({ src, alt: alt.trim(), caption: (title ?? '').trim() })
      continue
    }
    // Anything that still looks like an image line (unsafe or malformed) must
    // never be promoted to a caption.
    if (line.startsWith('![')) continue
    const caption = stripEmphasis(line)
    const last = items[items.length - 1]
    if (last && !last.caption && caption.length > 0 && caption.length <= 240) {
      last.caption = caption
    }
  }
  return items
}
