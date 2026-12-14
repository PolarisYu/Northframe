import { stringify } from 'yaml'

/** Canonical front-matter key order shared with `docs/TEMPLATES.md`. */
export const KEY_ORDER = [
  'title', 'slug', 'summary', 'publishedAt', 'updatedAt',
  'category', 'tags', 'cover', 'top', 'template', 'visibility',
] as const

export interface ArticleFields {
  title: string
  slug: string
  summary: string
  publishedAt: string
  updatedAt: string
  category: string
  tags: string[]
  cover: string
  top: number
  template: string
  visibility: string
}

/** Split a Markdown file into its YAML front matter and body. */
export function splitDocument(source: string) {
  // Consume the closing delimiter plus at most one separating blank line, and
  // normalize CRLF front matter so the editor can compare it with what it writes.
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?(?:\r?\n)?/.exec(source)
  if (!match) return null
  return { front: (match[1] ?? '').replace(/\r\n/g, '\n'), body: source.slice(match[0].length) }
}

/** Rebuild the file with the canonical key order, dropping empty optional fields. */
export function composeDocument(fields: ArticleFields, body: string) {
  const record: Record<string, unknown> = {}
  for (const key of KEY_ORDER) {
    const value = fields[key]
    if (value === '' || value === undefined) continue
    record[key] = value
  }
  const yaml = stringify(record, { lineWidth: 0 }).trimEnd()
  return `---\n${yaml}\n---\n\n${body.replace(/^\n+/, '')}`
}

export function tagsToText(tags: string[]) {
  return tags.join(', ')
}

/** Map parsed front matter onto the console form, tolerating missing fields. */
export function fieldsFromMetadata(metadata: Record<string, unknown>, fallbackSlug: string): ArticleFields {
  return {
    title: String(metadata.title ?? ''),
    slug: String(metadata.slug ?? fallbackSlug),
    summary: String(metadata.summary ?? ''),
    publishedAt: String(metadata.publishedAt ?? ''),
    updatedAt: typeof metadata.updatedAt === 'string' ? metadata.updatedAt : '',
    category: String(metadata.category ?? ''),
    tags: Array.isArray(metadata.tags) ? metadata.tags.map(String) : [],
    cover: typeof metadata.cover === 'string' ? metadata.cover : '',
    top: typeof metadata.top === 'number' ? metadata.top : 0,
    template: String(metadata.template ?? 'metro-technical'),
    visibility: String(metadata.visibility ?? 'public'),
  }
}

export function textToTags(text: string) {
  const seen = new Set<string>()
  return text
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter((tag) => {
      if (!tag || seen.has(tag)) return false
      seen.add(tag)
      return true
    })
}
