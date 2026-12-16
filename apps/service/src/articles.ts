import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readPublicPost } from '@northframe/content'
import { DraftConflictError, DraftError, writeDraft } from './drafts'
import { contentMutationKey, serializedContentMutation } from './mutation-lock'

const MAX_ARTICLE_BYTES = 2 * 1024 * 1024
const MAX_REVISIONS = 20
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
const REVISION_NAME_PATTERN = /^[A-Za-z0-9._-]+\.md$/

export class ArticleError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'ArticleError'
  }
}

/** The on-disk article differs from the client's If-Match base revision. */
export class ArticleConflictError extends ArticleError {
  constructor(readonly currentDigest: string | null) {
    super('Article changed on the server; reload before saving', 409)
    this.name = 'ArticleConflictError'
  }
}

export interface ArticleContent {
  content: string
  digest: string
}

export interface ArticleRevision {
  name: string
  bytes: number
  modifiedAt: string
}

// Serialize reads and mutations per article. In particular, two If-Match saves
// cannot both pass the digest check and overwrite one another in this process.
// The same key is used by draft promotion and public removal.
function serialized<T>(key: string, operation: () => Promise<T>): Promise<T> {
  return serializedContentMutation(key, operation)
}

function articleKey(publicContentRoot: string, slug: string) {
  return contentMutationKey(path.resolve(publicContentRoot), slug)
}

function assertArticleSlug(slug: string) {
  if (!SLUG_PATTERN.test(slug)) throw new ArticleError('Invalid article slug')
}

function assertRevisionName(name: string) {
  if (!REVISION_NAME_PATTERN.test(name) || name.includes('..')) {
    throw new ArticleError('Invalid article revision name')
  }
}

function digestOf(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

function isWithin(root: string, candidate: string) {
  const relative = path.relative(root, candidate)
  return relative === '' || (
    relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative)
  )
}

function assertOutside(publicContentRoot: string, otherRoot: string, label: string) {
  if (isWithin(path.resolve(publicContentRoot), path.resolve(otherRoot))) {
    throw new ArticleError(`${label} must be outside the public content root`)
  }
}

async function lstatOrNull(filePath: string) {
  try {
    return await lstat(filePath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function ensureRealDirectory(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o755 })
  const info = await lstat(directory)
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new ArticleError('Content storage must use real directories, not symbolic links')
  }
  return realpath(directory)
}

function assertRegularArticleFile(info: Awaited<ReturnType<typeof lstat>>) {
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new ArticleError('Article path is not a regular file')
  }
}

async function postsDirectory(publicContentRoot: string) {
  const configuredRoot = path.resolve(publicContentRoot)
  const directory = await ensureRealDirectory(path.join(configuredRoot, 'posts'))
  const canonicalRoot = await realpath(configuredRoot)
  if (!isWithin(canonicalRoot, directory)) {
    throw new ArticleError('Posts directory escapes the public content root')
  }
  return directory
}

async function externalSiblingRoot(publicContentRoot: string, name: 'revisions' | 'trash') {
  const label = name === 'revisions' ? 'Revisions root' : 'Trash root'
  const configuredRoot = path.resolve(publicContentRoot)
  const sibling = path.join(path.dirname(configuredRoot), name)
  assertOutside(configuredRoot, sibling, label)

  const canonicalPublicRoot = await realpath(configuredRoot)
  const canonicalSibling = await ensureRealDirectory(sibling)
  assertOutside(canonicalPublicRoot, canonicalSibling, label)
  return canonicalSibling
}

async function articleRevisionsDirectory(publicContentRoot: string, slug: string) {
  const revisionsRoot = await externalSiblingRoot(publicContentRoot, 'revisions')
  const directory = await ensureRealDirectory(path.join(revisionsRoot, slug))
  if (!isWithin(revisionsRoot, directory)) {
    throw new ArticleError('Article revision directory escapes the revisions root')
  }
  return directory
}

async function readCurrentArticle(publicContentRoot: string, slug: string) {
  assertArticleSlug(slug)
  const directory = await postsDirectory(publicContentRoot)
  const target = path.join(directory, `${slug}.md`)
  const info = await lstatOrNull(target)
  if (!info) return { directory, target, article: null }
  assertRegularArticleFile(info)

  const canonicalTarget = await realpath(target)
  if (!isWithin(directory, canonicalTarget)) {
    throw new ArticleError('Article path escapes the posts directory')
  }
  if (info.size > MAX_ARTICLE_BYTES) {
    throw new ArticleError('Article exceeds the 2 MiB limit', 413)
  }
  const data = await readFile(target)
  // The size may have changed between lstat and read; never decode an unbounded file.
  if (data.length > MAX_ARTICLE_BYTES) {
    throw new ArticleError('Article exceeds the 2 MiB limit', 413)
  }
  return {
    directory,
    target,
    article: { content: data.toString('utf8'), digest: digestOf(data) },
  }
}

function articleData(content: string) {
  if (content.includes('\uFFFD')) throw new ArticleError('Article is not valid UTF-8 text')
  const data = Buffer.from(content, 'utf8')
  // Buffer replaces lone UTF-16 surrogates with U+FFFD; a round trip rejects those too.
  if (data.toString('utf8') !== content) throw new ArticleError('Article is not valid UTF-8 text')
  if (data.length > MAX_ARTICLE_BYTES) throw new ArticleError('Article exceeds the 2 MiB limit', 413)
  return data
}

function assertExpectedDigest(expectedDigest: string) {
  if (!/^[a-f0-9]{64}$/.test(expectedDigest)) {
    throw new ArticleError('A valid expected article digest is required')
  }
}

async function validatePublicArticle(slug: string, data: Buffer) {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'northframe-article-'))
  try {
    const temporaryFile = path.join(temporaryDirectory, `${slug}.md`)
    await writeFile(temporaryFile, data, { flag: 'wx', mode: 0o644 })
    try {
      await readPublicPost(temporaryFile)
    } catch (error) {
      const detail = (error instanceof Error ? error.message : 'invalid metadata')
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .trim()
        .slice(0, 1_000)
      throw new ArticleError(`Article is not publishable: ${detail || 'invalid metadata'}`, 422)
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

async function readRevisionFile(publicContentRoot: string, slug: string, name: string) {
  const directory = await articleRevisionsDirectory(publicContentRoot, slug)
  const target = path.join(directory, name)
  const info = await lstatOrNull(target)
  if (!info) return null
  assertRegularArticleFile(info)

  const canonicalTarget = await realpath(target)
  if (!isWithin(directory, canonicalTarget)) {
    throw new ArticleError('Article revision path escapes the revisions directory')
  }
  if (info.size > MAX_ARTICLE_BYTES) {
    throw new ArticleError('Article revision exceeds the 2 MiB limit', 413)
  }
  const data = await readFile(target)
  if (data.length > MAX_ARTICLE_BYTES) {
    throw new ArticleError('Article revision exceeds the 2 MiB limit', 413)
  }
  return { data, content: data.toString('utf8'), digest: digestOf(data) }
}

function safeTimestamp(time: number) {
  return new Date(time).toISOString().replace(/[:.]/g, '-')
}

async function snapshotArticle(publicContentRoot: string, slug: string, target: string) {
  const directory = await articleRevisionsDirectory(publicContentRoot, slug)

  const startedAt = Date.now()
  for (let attempt = 0; ; attempt += 1) {
    const snapshot = path.join(directory, `${safeTimestamp(startedAt + attempt)}.md`)
    try {
      // EXCL prevents same-millisecond saves from replacing an older snapshot.
      await copyFile(target, snapshot, constants.COPYFILE_EXCL)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }

  const entries = await readdir(directory, { withFileTypes: true })
  const snapshots = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort()
  const excess = snapshots.length - MAX_REVISIONS
  for (const name of excess > 0 ? snapshots.slice(0, excess) : []) {
    await unlink(path.join(directory, name))
  }
}

async function replaceArticle(directory: string, target: string, slug: string, data: Buffer) {
  const temporary = path.join(directory, `.${slug}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o644 })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

export async function readArticle(publicContentRoot: string, slug: string): Promise<ArticleContent | null> {
  return serialized(articleKey(publicContentRoot, slug), async () => {
    return (await readCurrentArticle(publicContentRoot, slug)).article
  })
}

export async function writeArticle(
  publicContentRoot: string,
  slug: string,
  content: string,
  expectedDigest: string,
): Promise<ArticleContent> {
  assertArticleSlug(slug)
  assertExpectedDigest(expectedDigest)
  const data = articleData(content)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const current = await readCurrentArticle(publicContentRoot, slug)
    const currentDigest = current.article?.digest ?? null
    if (currentDigest !== expectedDigest) throw new ArticleConflictError(currentDigest)

    // Validate exact bytes under the real slug filename before making a snapshot
    // or touching the published source.
    await validatePublicArticle(slug, data)
    await snapshotArticle(publicContentRoot, slug, current.target)
    await replaceArticle(current.directory, current.target, slug, data)
    return { content, digest: digestOf(data) }
  })
}

/**
 * Promote a draft into the public store. Creating a new public article is
 * safe without a base digest; overwriting an existing public article requires
 * its exact current digest and snapshots the previous bytes into revisions.
 */
export async function promoteDraftToPublic(
  publicContentRoot: string,
  slug: string,
  content: string,
  expectedDigest: string | null = null,
): Promise<ArticleContent> {
  assertArticleSlug(slug)
  if (expectedDigest !== null) assertExpectedDigest(expectedDigest)
  const data = articleData(content)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const current = await readCurrentArticle(publicContentRoot, slug)
    const currentDigest = current.article?.digest ?? null
    if (current.article) {
      if (expectedDigest === null || currentDigest !== expectedDigest) {
        throw new ArticleConflictError(currentDigest)
      }
    } else if (expectedDigest !== null) {
      throw new ArticleConflictError(null)
    }
    await validatePublicArticle(slug, data)
    if (current.article) await snapshotArticle(publicContentRoot, slug, current.target)
    await replaceArticle(current.directory, current.target, slug, data)
    return { content, digest: digestOf(data) }
  })
}

export async function listArticleRevisions(
  publicContentRoot: string,
  slug: string,
): Promise<ArticleRevision[]> {
  assertArticleSlug(slug)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const directory = await articleRevisionsDirectory(publicContentRoot, slug)
    const entries = await readdir(directory, { withFileTypes: true })
    const names = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => entry.name)
      .sort()
      .reverse()
    const revisions: ArticleRevision[] = []

    for (const name of names) {
      if (revisions.length === 100) break
      // Recheck with lstat: a dirent can be stale, and links are never revisions.
      const info = await lstatOrNull(path.join(directory, name))
      if (!info || !info.isFile() || info.isSymbolicLink()) continue
      revisions.push({ name, bytes: info.size, modifiedAt: info.mtime.toISOString() })
    }
    return revisions
  })
}

export async function readArticleRevision(
  publicContentRoot: string,
  slug: string,
  name: string,
): Promise<ArticleContent | null> {
  assertArticleSlug(slug)
  assertRevisionName(name)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const revision = await readRevisionFile(publicContentRoot, slug, name)
    return revision ? { content: revision.content, digest: revision.digest } : null
  })
}

export async function restoreArticleRevision(
  publicContentRoot: string,
  slug: string,
  name: string,
  expectedDigest: string,
): Promise<ArticleContent> {
  assertArticleSlug(slug)
  assertRevisionName(name)
  assertExpectedDigest(expectedDigest)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const current = await readCurrentArticle(publicContentRoot, slug)
    const currentDigest = current.article?.digest ?? null
    if (currentDigest !== expectedDigest) throw new ArticleConflictError(currentDigest)

    const revision = await readRevisionFile(publicContentRoot, slug, name)
    if (!revision) throw new ArticleError('Article revision not found', 404)
    await validatePublicArticle(slug, revision.data)

    // Preserve the pre-restore bytes before replacing the published source.
    await snapshotArticle(publicContentRoot, slug, current.target)
    await replaceArticle(current.directory, current.target, slug, revision.data)
    return { content: revision.content, digest: revision.digest }
  })
}

export async function unpublishArticle(
  publicContentRoot: string,
  draftsRoot: string,
  slug: string,
): Promise<ArticleContent> {
  assertArticleSlug(slug)
  assertOutside(publicContentRoot, draftsRoot, 'Drafts root')

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const current = await readCurrentArticle(publicContentRoot, slug)
    if (!current.article) throw new ArticleError('Article not found', 404)

    const canonicalPublicRoot = await realpath(path.resolve(publicContentRoot))
    const canonicalDraftsRoot = await ensureRealDirectory(path.resolve(draftsRoot))
    assertOutside(canonicalPublicRoot, canonicalDraftsRoot, 'Drafts root')

    // Do not even inspect an existing target: create-only semantics are enforced
    // again by writeDraft on the same per-draft queue used by the draft API.
    const draftTarget = path.join(canonicalDraftsRoot, `${slug}.md`)
    if (await lstatOrNull(draftTarget)) {
      throw new ArticleError('A draft with this slug already exists', 409)
    }
    articleData(current.article.content)

    let draft
    try {
      draft = await writeDraft(draftsRoot, slug, current.article.content, null)
    } catch (error) {
      if (error instanceof DraftConflictError) {
        throw new ArticleError('A draft with this slug already exists', 409)
      }
      if (error instanceof DraftError) throw new ArticleError(error.message, error.statusCode)
      throw error
    }

    // The draft is durable before the public source is removed. Recheck the file
    // type so a swapped symlink is never followed or treated as an article.
    const latest = await lstatOrNull(current.target)
    if (!latest) throw new ArticleError('Article not found', 404)
    assertRegularArticleFile(latest)
    const canonicalTarget = await realpath(current.target)
    if (!isWithin(current.directory, canonicalTarget)) {
      throw new ArticleError('Article path escapes the posts directory')
    }
    await unlink(current.target)
    return draft
  })
}

export async function trashArticle(
  publicContentRoot: string,
  slug: string,
  expectedDigest?: string,
): Promise<{ name: string }> {
  assertArticleSlug(slug)
  if (expectedDigest !== undefined) assertExpectedDigest(expectedDigest)

  return serialized(articleKey(publicContentRoot, slug), async () => {
    const current = await readCurrentArticle(publicContentRoot, slug)
    if (!current.article) throw new ArticleError('Article not found', 404)
    if (expectedDigest !== undefined && current.article.digest !== expectedDigest) {
      throw new ArticleConflictError(current.article.digest)
    }

    const trashRoot = await externalSiblingRoot(publicContentRoot, 'trash')
    const latest = await lstatOrNull(current.target)
    if (!latest) throw new ArticleError('Article not found', 404)
    assertRegularArticleFile(latest)
    const canonicalTarget = await realpath(current.target)
    if (!isWithin(current.directory, canonicalTarget)) {
      throw new ArticleError('Article path escapes the posts directory')
    }

    const startedAt = Date.now()
    let name = ''
    let destination = ''
    for (let attempt = 0; ; attempt += 1) {
      name = `${safeTimestamp(startedAt + attempt)}-${slug}.md`
      destination = path.join(trashRoot, name)
      if (!await lstatOrNull(destination)) break
    }
    await rename(current.target, destination)
    return { name }
  })
}
