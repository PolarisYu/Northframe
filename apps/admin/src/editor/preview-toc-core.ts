import type { ArticleViewTocEntry } from '@northframe/article-view'

export interface PreviewTocBlock {
  text: string
}

export type PreviewTocDigest = Pick<ArticleViewTocEntry, 'text' | 'level'>

/** Bounded per-document cache of heading entries keyed by block Markdown. */
export type PreviewTocCache = Map<string, PreviewTocDigest[]>

export interface PreviewTocCoreOptions {
  /** Extract h2/h3 heading text + level from one block's Markdown. */
  extract: (markdown: string) => PreviewTocDigest[]
  slugify: (text: string) => string
  maxEntries?: number
}

const DEFAULT_MAX_ENTRIES = 2048

/**
 * Build the preview TOC incrementally from already-parsed editor blocks rather
 * than re-parsing the whole document on every keystroke. Only the block being
 * edited is extracted again; untouched blocks reuse cached heading metadata.
 * Stale cache entries (for superseded drafts) are pruned once the cache grows
 * past its budget, while keys still present in the document are never evicted
 * so even very long documents cannot thrash on every edit.
 */
export function collectPreviewTocCore(
  blocks: readonly PreviewTocBlock[],
  cache: PreviewTocCache,
  options: PreviewTocCoreOptions,
): ArticleViewTocEntry[] {
  const headings: PreviewTocDigest[] = []
  const currentKeys = new Set<string>()
  for (const block of blocks) {
    const key = block.text
    if (!key) continue
    currentKeys.add(key)
    let entries = cache.get(key)
    if (!entries) {
      entries = options.extract(key)
      cache.set(key, entries)
    }
    for (const entry of entries) headings.push(entry)
  }
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES
  if (cache.size > maxEntries) {
    for (const key of cache.keys()) {
      if (!currentKeys.has(key)) cache.delete(key)
    }
  }

  const used = new Set<string>()
  return headings.map((entry) => {
    const base = options.slugify(entry.text) || 'section'
    let id = base
    let suffix = 2
    while (used.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    used.add(id)
    return { id, text: entry.text, level: entry.level }
  })
}
