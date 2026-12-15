export * from './site'

import { readdir, lstat, readFile } from 'node:fs/promises'
import path from 'node:path'
import YAML from 'yaml'
import { z } from 'zod'

const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024
const MAX_FRONTMATTER_BYTES = 64 * 1024
const MAX_CONTENT_FILES = 1_000

export const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Slug must contain only lowercase letters, digits, and hyphens')

const safeResourceUrl = (value: string) =>
  value.startsWith('/media/') || value.startsWith('https://')

export const ARTICLE_TEMPLATES = [
  'metro-technical',
  'editorial-serif',
  'swiss-research',
  'photo-journal',
  'project-log',
] as const
export const articleTemplateSchema = z.enum(ARTICLE_TEMPLATES)

/**
 * Cover crop offset from the image centre, in object-position percentage
 * points (-50 = left/top edge, 0 = centre, 50 = right/bottom edge). This is
 * resolution-independent and adapts to responsive header aspect ratios.
 */
export const coverPositionSchema = z.object({
  x: z.number().min(-50).max(50),
  y: z.number().min(-50).max(50),
}).strict()

const metadataBase = z
  .object({
    title: z.string().trim().min(1).max(200),
    slug: slugSchema,
    summary: z.string().trim().min(1).max(500),
    publishedAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
    category: z.string().trim().min(1).max(50),
    tags: z.array(z.string().trim().min(1).max(40)).max(16).default([]),
    cover: z.string().max(2048).refine(safeResourceUrl).optional(),
    coverPosition: coverPositionSchema.optional(),
    top: z.number().int().min(0).max(10_000).default(0),
    // Optional per-article layout; the public site defaults to the technical
    // template so existing content needs no change.
    template: articleTemplateSchema.default('metro-technical'),
  })
  .strict()

export const publicMetadataSchema = metadataBase.extend({
  visibility: z.enum(['public', 'unlisted']).default('public'),
})

export const privateMetadataSchema = metadataBase.extend({
  visibility: z.literal('password'),
  passwordHash: z
    .string()
    .regex(/^scrypt\$[A-Za-z0-9+/]+={0,2}\$[a-f0-9]{64,256}$/),
})

export type PublicMetadata = z.infer<typeof publicMetadataSchema>
export type PrivateMetadata = z.infer<typeof privateMetadataSchema>

export interface PublicPost {
  metadata: PublicMetadata
  content: string
  excerpt: string
}

export interface PrivatePost {
  metadata: PrivateMetadata
  content: string
  excerpt: string
}

function frontmatterParts(source: string, filePath: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  if (!match || match.index !== 0) {
    throw new Error(`${filePath}: missing or malformed front matter`)
  }

  const yamlSource = match[1] ?? ''
  if (Buffer.byteLength(yamlSource, 'utf8') > MAX_FRONTMATTER_BYTES) {
    throw new Error(`${filePath}: front matter exceeds ${MAX_FRONTMATTER_BYTES} bytes`)
  }

  return {
    yamlSource,
    body: source.slice(match[0].length).trim(),
  }
}

function parseYaml(yamlSource: string, filePath: string): unknown {
  const document = YAML.parseDocument(yamlSource, {
    uniqueKeys: true,
    strict: true,
    schema: 'core',
  })

  if (document.errors.length > 0) {
    throw new Error(`${filePath}: ${document.errors[0]?.message ?? 'invalid YAML'}`)
  }

  return document.toJS({ maxAliasCount: 32 })
}

function assertSafeRoot(root: string) {
  const resolved = path.resolve(root)
  const parent = path.dirname(resolved)
  if (resolved === parent) {
    throw new Error('Content root cannot be a filesystem root')
  }
  return resolved
}

async function assertRealDirectory(directory: string) {
  const stat = await lstat(directory)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`${directory}: expected a real directory, not a symbolic link`)
  }
}

async function markdownFiles(root: string): Promise<string[]> {
  const resolvedRoot = assertSafeRoot(root)
  await assertRealDirectory(resolvedRoot)
  const files: string[] = []

  async function visit(directory: string) {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name)
      const relative = path.relative(resolvedRoot, entryPath)
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`${entryPath}: path escapes the content root`)
      }
      if (entry.isSymbolicLink()) {
        throw new Error(`${entryPath}: symbolic links are not allowed in content storage`)
      }
      if (entry.isDirectory()) {
        await visit(entryPath)
      } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.md') {
        files.push(entryPath)
        if (files.length > MAX_CONTENT_FILES) {
          throw new Error(`Content store exceeds ${MAX_CONTENT_FILES} Markdown files`)
        }
      }
    }
  }

  await visit(resolvedRoot)
  return files.sort()
}

async function readMarkdown<T>(filePath: string, schema: z.ZodType<T>) {
  const stat = await lstat(filePath)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_MARKDOWN_BYTES) {
    throw new Error(`${filePath}: invalid file type or Markdown file too large`)
  }

  const source = await readFile(filePath, 'utf8')
  const { yamlSource, body } = frontmatterParts(source, filePath)
  const metadata = schema.parse(parseYaml(yamlSource, filePath)) as T & { slug: string }

  const expectedFilename = `${metadata.slug}.md`
  if (path.basename(filePath) !== expectedFilename) {
    throw new Error(`${filePath}: filename must match slug (${expectedFilename})`)
  }

  const [excerpt = ''] = body.split(/<!--\s*more\s*-->/i)
  return { metadata, content: body, excerpt: excerpt.trim() }
}

async function loadCollection<T>(directory: string, schema: z.ZodType<T>) {
  const files = await markdownFiles(directory)
  const records = []
  const slugs = new Set<string>()

  for (const file of files) {
    const record = await readMarkdown(file, schema)
    if (slugs.has(record.metadata.slug)) {
      throw new Error(`Duplicate content slug: ${record.metadata.slug}`)
    }
    slugs.add(record.metadata.slug)
    records.push(record)
  }

  return records
}

/** Validate one on-disk Markdown file as a complete public post (used by draft promotion). */
export async function readPublicPost(filePath: string): Promise<PublicPost> {
  return readMarkdown(filePath, publicMetadataSchema)
}

/** Validate one on-disk Markdown file as a password-protected private post. */
export async function readPrivatePost(filePath: string): Promise<PrivatePost> {
  return readMarkdown(filePath, privateMetadataSchema)
}

export async function loadPublicPosts(publicContentRoot: string): Promise<PublicPost[]> {  const posts = await loadCollection(
    path.join(publicContentRoot, 'posts'),
    publicMetadataSchema,
  )

  return posts.sort((a, b) => {
    if (a.metadata.top !== b.metadata.top) return b.metadata.top - a.metadata.top
    return b.metadata.publishedAt.localeCompare(a.metadata.publishedAt)
  })
}

export async function loadPrivatePosts(privateContentRoot: string): Promise<PrivatePost[]> {
  return loadCollection(path.join(privateContentRoot, 'posts'), privateMetadataSchema)
}

export function publicPostSummaries(posts: PublicPost[]) {
  return posts
    .filter((post) => post.metadata.visibility === 'public')
    .map(({ metadata, excerpt }) => ({
      slug: metadata.slug,
      title: metadata.title,
      summary: metadata.summary || excerpt.slice(0, 240),
      publishedAt: metadata.publishedAt,
      updatedAt: metadata.updatedAt,
      category: metadata.category,
      tags: metadata.tags,
      cover: metadata.cover,
      top: metadata.top,
    }))
}
