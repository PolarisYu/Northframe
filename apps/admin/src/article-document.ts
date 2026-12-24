import { parse, stringify } from 'yaml'
import { ARTICLE_TEMPLATES, type ArticleTemplateId } from '@northframe/content/templates'

/** Canonical front-matter key order shared with `docs/TEMPLATES.md`. */
export const KEY_ORDER = [
  'title', 'slug', 'summary', 'publishedAt', 'updatedAt',
  'category', 'tags', 'cover', 'coverPosition', 'top', 'template', 'visibility',
] as const

export interface CoverPosition {
  x: number
  y: number
}

export interface ArticleFields {
  title: string
  slug: string
  summary: string
  publishedAt: string
  updatedAt: string
  category: string
  tags: string[]
  cover: string
  coverPosition: CoverPosition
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
    if (key === 'coverPosition') {
      const position = fields.coverPosition
      if (!fields.cover || !position || (position.x === 0 && position.y === 0)) continue
      record[key] = { x: position.x, y: position.y }
      continue
    }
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

function coverPositionFromMetadata(value: unknown): CoverPosition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { x: 0, y: 0 }
  const record = value as Record<string, unknown>
  const x = typeof record.x === 'number' && Number.isFinite(record.x) ? record.x : 0
  const y = typeof record.y === 'number' && Number.isFinite(record.y) ? record.y : 0
  return { x, y }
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
    coverPosition: coverPositionFromMetadata(metadata.coverPosition),
    top: typeof metadata.top === 'number' ? metadata.top : 0,
    template: String(metadata.template ?? 'metro-technical'),
    visibility: String(metadata.visibility ?? 'public'),
  }
}

/** Initial Markdown for a newly created server draft ("新建文章"). */
export function starterDraftDocument(slug: string, now = new Date()) {
  const fields = fieldsFromMetadata({ title: slug, summary: '待填写摘要', category: '随笔' }, slug)
  fields.publishedAt = now.toISOString()
  return composeDocument(fields, `# ${slug}\n\n`)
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

export interface ArticlePreviewMetadata {
  title: string
  summary: string
  category: string
  tags: string[]
  publishedAt: string
  cover: string
  coverPosition: CoverPosition
  template: ArticleTemplateId
}

export function normaliseArticleTemplate(value: unknown): ArticleTemplateId {
  return typeof value === 'string' && (ARTICLE_TEMPLATES as readonly string[]).includes(value)
    ? value as ArticleTemplateId
    : 'metro-technical'
}

/** Public-template preview data derived from the editor's metadata form. */
export function previewMetadataFromFields(fields: ArticleFields | null): ArticlePreviewMetadata {
  if (!fields) {
    return {
      title: '未命名草稿',
      summary: '',
      category: '',
      tags: [],
      publishedAt: '',
      cover: '',
      coverPosition: { x: 0, y: 0 },
      template: 'metro-technical',
    }
  }
  return {
    title: fields.title.trim() || '未命名草稿',
    summary: fields.summary,
    category: fields.category,
    tags: fields.tags,
    publishedAt: fields.publishedAt,
    cover: fields.cover,
    coverPosition: fields.coverPosition,
    template: normaliseArticleTemplate(fields.template),
  }
}

/** Parse the latest Markdown (front matter + body) for the live template preview. */
export function previewFromMarkdown(markdown: string): { metadata: ArticlePreviewMetadata; content: string } {
  const parts = splitDocument(markdown)
  if (!parts) return { metadata: previewMetadataFromFields(null), content: markdown }
  try {
    const metadata = parse(parts.front) as Record<string, unknown>
    return { metadata: previewMetadataFromFields(fieldsFromMetadata(metadata, 'preview')), content: parts.body }
  } catch {
    return { metadata: previewMetadataFromFields(null), content: parts.body }
  }
}
