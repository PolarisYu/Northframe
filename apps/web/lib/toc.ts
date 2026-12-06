/**
 * Heading anchors and table-of-contents extraction, shared by the public
 * templates. IDs are stable between the TOC and the rendered headings.
 */

import { slugifyHeading } from '@northframe/ui/headings'

export interface TocEntry {
  id: string
  text: string
  level: 2 | 3
}

const FENCE_RE = /^(?: {0,3})(`{3,}|~{3,})/

/** Extract h2/h3 headings in source order, skipping fenced code blocks. */
export function extractToc(source: string): TocEntry[] {
  const entries: TocEntry[] = []
  const seen = new Map<string, number>()
  let fence: string | null = null

  for (const line of source.replace(/\r\n/g, '\n').split('\n')) {
    const marker = FENCE_RE.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      continue
    }
    if (marker) {
      fence = marker
      continue
    }
    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line)
    if (!match) continue
    const level = match[1]?.length as 2 | 3
    const text = (match[2] ?? '').replace(/[*_`]/g, '').trim()
    const base = slugifyHeading(text) || 'section'
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    entries.push({ id: count === 1 ? base : `${base}-${count}`, text, level })
  }
  return entries
}
