import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import YAML from 'yaml'

export const MAX_DRAFT_BYTES = 2 * 1024 * 1024
export const MAX_DRAFT_FILES = 1_000
const MAX_FRONTMATTER_BYTES = 64 * 1024
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

export class DraftError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'DraftError'
  }
}

/** The on-disk revision differs from the client's If-Match base revision. */
export class DraftConflictError extends DraftError {
  constructor(readonly currentDigest: string | null) {
    super('Draft changed on the server; reload before saving', 409)
    this.name = 'DraftConflictError'
  }
}

export interface DraftSummary {
  slug: string
  title: string | null
  bytes: number
  modifiedAt: string
}

export interface DraftContent {
  content: string
  digest: string
}

// Serialize check-then-write per draft. Two concurrent If-Match saves must not
// both pass and silently overwrite each other (single-process alpha writer).
const queues = new Map<string, Promise<unknown>>()

function serialized<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  const result = previous.catch(() => undefined).then(operation)
  const tracked = result.catch(() => undefined)
  queues.set(key, tracked)
  void tracked.finally(() => {
    if (queues.get(key) === tracked) queues.delete(key)
  })
  return result
}

function digestOf(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

export function parseStrictDraftYaml(source: string): unknown {
  const document = YAML.parseDocument(source, {
    uniqueKeys: true,
    strict: true,
    schema: 'core',
  })
  if (document.errors.length > 0) {
    throw new DraftError(`Draft front matter is not valid YAML: ${document.errors[0]?.message ?? 'parse error'}`)
  }
  return document.toJS({ maxAliasCount: 32 })
}

function isDraftFilename(name: string) {
  if (!name.endsWith('.md')) return false
  const slug = name.slice(0, -3)
  return slug.length <= 80 && SLUG_PATTERN.test(slug)
}

async function ensureRoot(root: string) {
  await mkdir(root, { recursive: true, mode: 0o755 })
  return realpath(root)
}

async function lstatOrNull(filePath: string) {
  try {
    return await lstat(filePath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function assertRegularDraftFile(info: Awaited<ReturnType<typeof lstat>>) {
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new DraftError('Draft path is not a regular file')
  }
}

/** Best-effort title for the draft list; strict metadata validation belongs to publishing. */
async function readTitle(filePath: string): Promise<string | null> {
  try {
    const handle = await open(filePath, 'r')
    try {
      const buffer = Buffer.alloc(MAX_FRONTMATTER_BYTES + 1)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      const head = buffer.toString('utf8', 0, bytesRead)
      const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(head)
      const yamlSource = match?.[1]
      if (!yamlSource) return null
      const metadata = parseStrictDraftYaml(yamlSource)
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
      const title = (metadata as { title?: unknown }).title
      return typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : null
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

export async function listDrafts(root: string): Promise<DraftSummary[]> {
  const directory = await ensureRoot(root)
  const entries = await readdir(directory, { withFileTypes: true })
  const drafts: DraftSummary[] = []
  for (const entry of entries) {
    // Dirent filtering already excludes symlinks, directories and temp files.
    if (!entry.isFile() || !isDraftFilename(entry.name)) continue
    const filePath = path.join(directory, entry.name)
    const info = await stat(filePath)
    if (!info.isFile() || info.size > MAX_DRAFT_BYTES) continue
    drafts.push({
      slug: entry.name.slice(0, -3),
      title: await readTitle(filePath),
      bytes: info.size,
      modifiedAt: info.mtime.toISOString(),
    })
    if (drafts.length >= MAX_DRAFT_FILES) break
  }
  drafts.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
  return drafts
}

export async function readDraft(root: string, slug: string): Promise<DraftContent | null> {
  const directory = await ensureRoot(root)
  const target = path.join(directory, `${slug}.md`)
  const info = await lstatOrNull(target)
  if (!info) return null
  assertRegularDraftFile(info)
  if (info.size > MAX_DRAFT_BYTES) throw new DraftError('Draft exceeds the 2 MiB limit', 413)
  const data = await readFile(target)
  return { content: data.toString('utf8'), digest: digestOf(data) }
}

/**
 * expectedDigest === null means "create only": an existing draft is a conflict.
 * Otherwise the current on-disk digest must match exactly (no last-write-wins).
 */
export async function writeDraft(
  root: string,
  slug: string,
  content: string,
  expectedDigest: string | null,
): Promise<DraftContent> {
  if (content.includes('\uFFFD')) throw new DraftError('Draft is not valid UTF-8 text')
  const data = Buffer.from(content, 'utf8')
  if (data.length > MAX_DRAFT_BYTES) throw new DraftError('Draft exceeds the 2 MiB limit', 413)

  return serialized(`${root}:${slug}`, async () => {
    const directory = await ensureRoot(root)
    const target = path.join(directory, `${slug}.md`)
    const info = await lstatOrNull(target)
    if (info) {
      assertRegularDraftFile(info)
      if (info.size > MAX_DRAFT_BYTES) throw new DraftError('Existing draft exceeds the 2 MiB limit', 413)
    }
    const currentDigest = info ? digestOf(await readFile(target)) : null

    if (expectedDigest === null) {
      if (currentDigest !== null) throw new DraftConflictError(currentDigest)
      const entries = await readdir(directory, { withFileTypes: true })
      const count = entries.filter((entry) => entry.isFile() && isDraftFilename(entry.name)).length
      if (count >= MAX_DRAFT_FILES) throw new DraftError('Draft store is full')
    } else if (currentDigest !== expectedDigest) {
      throw new DraftConflictError(currentDigest)
    }

    const temporary = path.join(directory, `.${slug}.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, data, { flag: 'wx', mode: 0o644 })
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true })
    }
    return { content, digest: digestOf(data) }
  })
}

/**
 * Copy validated content into a content store's posts/ directory. The draft
 * itself stays in place as the working copy; a same-slug target is an update.
 */
async function writeContentStoreFile(
  postsRoot: string,
  slug: string,
  content: string,
): Promise<DraftContent> {
  if (content.includes('\uFFFD')) throw new DraftError('Draft is not valid UTF-8 text')
  const data = Buffer.from(content, 'utf8')
  if (data.length > MAX_DRAFT_BYTES) throw new DraftError('Draft exceeds the 2 MiB limit', 413)
  return serialized(`store:${postsRoot}:${slug}`, async () => {
    await mkdir(postsRoot, { recursive: true, mode: 0o755 })
    const directory = await realpath(postsRoot)
    const target = path.join(directory, `${slug}.md`)
    const info = await lstatOrNull(target)
    if (info) assertRegularDraftFile(info)
    const temporary = path.join(directory, `.${slug}.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, data, { flag: 'wx', mode: 0o644 })
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true })
    }
    return { content, digest: digestOf(data) }
  })
}

export async function promoteDraftToPublic(
  publicContentRoot: string,
  slug: string,
  content: string,
): Promise<DraftContent> {
  return writeContentStoreFile(path.join(publicContentRoot, 'posts'), slug, content)
}

export async function promoteDraftToPrivate(
  privateContentRoot: string,
  slug: string,
  content: string,
): Promise<DraftContent> {
  return writeContentStoreFile(path.join(privateContentRoot, 'posts'), slug, content)
}

/** Remove a public post source when its slug becomes private (public → private). */
export async function removePublicPost(publicContentRoot: string, slug: string): Promise<boolean> {
  const target = path.join(publicContentRoot, 'posts', `${slug}.md`)
  const info = await lstatOrNull(target)
  if (!info) return false
  assertRegularDraftFile(info)
  await unlink(target)
  return true
}

export async function deleteDraft(root: string, slug: string, expectedDigest: string): Promise<void> {  return serialized(`${root}:${slug}`, async () => {
    const directory = await ensureRoot(root)
    const target = path.join(directory, `${slug}.md`)
    const info = await lstatOrNull(target)
    if (!info) throw new DraftError('Draft not found', 404)
    assertRegularDraftFile(info)
    const currentDigest = digestOf(await readFile(target))
    if (currentDigest !== expectedDigest) throw new DraftConflictError(currentDigest)
    await unlink(target)
  })
}
