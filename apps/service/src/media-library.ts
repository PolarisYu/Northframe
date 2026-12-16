import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, unlink, rmdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import {
  GALLERY_MEDIA_EDGES,
  MediaError,
  extractContentMediaUrls,
  galleryMediaVariantPath,
  listMedia,
  listMediaLibrary,
  normalizeMediaUrl,
  referenceFilesFor,
  type MediaLibraryEntry,
} from './media'

export type MediaStore = 'public' | 'private'
export type MediaReferenceStore = 'public' | 'drafts' | 'private'

export interface MediaMetadata {
  alt: string
  caption: string
}

export interface MediaLibraryReference {
  store: MediaReferenceStore
  file: string
}

export interface MediaLibraryDetail extends MediaLibraryEntry, MediaMetadata {
  width: number | null
  height: number | null
  references: MediaLibraryReference[]
}

export interface MediaLibraryUsage {
  total: number
  orphanCount: number
  orphans: string[]
  references: Record<string, MediaLibraryReference[]>
}

export interface MediaDeleteSkip {
  url: string
  reason: 'referenced' | 'invalid' | 'not-found' | 'derivative'
  references?: MediaLibraryReference[]
}

export interface MediaDeleteResult {
  deleted: string[]
  skipped: MediaDeleteSkip[]
}

export interface MediaScanRoot {
  store: MediaReferenceStore
  root: string
  files?: string[] | undefined
  onlyFiles?: boolean | undefined
}

const MAX_ALT = 300
const MAX_CAPTION = 1_000
const LIBRARY_URL_PREFIX: Record<MediaStore, string> = {
  public: '/media/',
  private: '/private-media/',
}
const LIBRARY_URL_EXTENSIONS = /\.(webp|jpe?g|png|gif|avif|svg)$/i
const GALLERY_VARIANT_FILE = /\.gallery-\d+\.webp$/i
const CAS_RELATIVE = /^[a-f0-9]{2}\/[a-f0-9]{2}\/([a-f0-9]{64})\.webp$/

const writeLocks = new Map<string, Promise<unknown>>()

/** Serialise read-modify-write cycles for one metadata file. */
async function withFileLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = writeLocks.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(task)
  writeLocks.set(key, run)
  try {
    return await run
  } finally {
    if (writeLocks.get(key) === run) writeLocks.delete(key)
  }
}

async function readJsonFile(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as unknown
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    if (error instanceof SyntaxError) return {}
    throw error
  }
}

async function writeJsonAtomic(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const data = `${JSON.stringify(value, null, 2)}\n`
  const temporary = `${file}.${randomUUID()}.tmp`
  await writeFile(temporary, data, { flag: 'wx', mode: 0o600 })
  try {
    await rename(temporary, file)
  } catch {
    // Some Windows configurations refuse to replace the target. Rewriting in
    // place is still safe for this small JSON document.
    await writeFile(file, data, { mode: 0o600 })
    await rm(temporary, { force: true })
  }
}

function normaliseText(value: unknown, max: number, label: string): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new MediaError(`${label} must be a string`)
  const clean = value.replace(/\u0000/g, '').trim()
  if ([...clean].length > max) throw new MediaError(`${label} is longer than ${max} characters`)
  return clean
}

export async function readMediaMetadata(metadataPath: string): Promise<Record<string, MediaMetadata>> {
  const raw = await readJsonFile(metadataPath)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const entries: Record<string, MediaMetadata> = {}
  for (const [url, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const record = value as Record<string, unknown>
    const alt = typeof record.alt === 'string' ? [...record.alt].slice(0, MAX_ALT).join('') : ''
    const caption = typeof record.caption === 'string' ? [...record.caption].slice(0, MAX_CAPTION).join('') : ''
    if (alt || caption) entries[url] = { alt, caption }
  }
  return entries
}

export async function saveMediaMetadata(
  metadataPath: string,
  url: string,
  alt: unknown,
  caption: unknown,
): Promise<MediaMetadata> {
  const cleanAlt = normaliseText(alt, MAX_ALT, 'Alt text')
  const cleanCaption = normaliseText(caption, MAX_CAPTION, 'Caption')
  await withFileLock(metadataPath, async () => {
    const all = await readMediaMetadata(metadataPath)
    if (cleanAlt || cleanCaption) all[url] = { alt: cleanAlt, caption: cleanCaption }
    else delete all[url]
    await writeJsonAtomic(metadataPath, all)
  })
  return { alt: cleanAlt, caption: cleanCaption }
}

async function deleteMediaMetadataKeys(metadataPath: string, urls: string[]) {
  if (urls.length === 0) return
  await withFileLock(metadataPath, async () => {
    const all = await readMediaMetadata(metadataPath)
    let changed = false
    for (const url of urls) {
      if (all[url]) {
        delete all[url]
        changed = true
      }
    }
    if (changed) await writeJsonAtomic(metadataPath, all)
  })
}

export async function listPrivateLibrary(mediaRoot: string): Promise<MediaLibraryEntry[]> {
  return (await listMedia(mediaRoot)).map((entry) => {
    const relative = entry.url.replace(/^\/media\//, '')
    const digest = path.posix.basename(relative, '.webp')
    return {
      url: `/private-media/${relative}`,
      preview: `/api/v1/admin/private-media/${digest}/file`,
      bytes: entry.bytes,
      modifiedAt: entry.modifiedAt,
    }
  })
}

export async function listMediaStore(mediaRoot: string, store: MediaStore): Promise<MediaLibraryEntry[]> {
  return store === 'private' ? listPrivateLibrary(mediaRoot) : listMediaLibrary(mediaRoot)
}

interface ResolvedLibraryFile {
  url: string
  relative: string
  absolute: string
  bytes: number
  modifiedAt: string
}

export async function resolveLibraryFile(
  mediaRoot: string,
  store: MediaStore,
  url: string,
): Promise<ResolvedLibraryFile> {
  const prefix = LIBRARY_URL_PREFIX[store]
  if (typeof url !== 'string' || !url.startsWith(prefix)) throw new MediaError('Invalid media URL')
  const raw = url.slice(prefix.length)
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    throw new MediaError('Invalid media URL')
  }
  if (!decoded || decoded.includes('\\') || decoded.includes('\u0000')) throw new MediaError('Invalid media URL')
  const segments = decoded.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new MediaError('Invalid media URL')
  }
  if (!LIBRARY_URL_EXTENSIONS.test(segments[segments.length - 1] ?? '')) {
    throw new MediaError('Invalid media URL')
  }

  const root = await realpath(mediaRoot).catch(() => null)
  if (!root) throw new MediaError('Media not found', 404)
  const target = path.join(root, ...segments)
  const info = await lstat(target).catch(() => null)
  if (!info || !info.isFile() || info.isSymbolicLink()) throw new MediaError('Media not found', 404)
  const canonical = await realpath(target).catch(() => null)
  if (!canonical || !canonical.startsWith(root + path.sep)) throw new MediaError('Media not found', 404)

  return {
    url: `${prefix}${segments.join('/')}`,
    relative: segments.join('/'),
    absolute: canonical,
    bytes: info.size,
    modifiedAt: info.mtime.toISOString(),
  }
}

export function privateMediaPreviewUrl(relative: string): string | null {
  const digest = CAS_RELATIVE.exec(relative)?.[1]
  return digest ? `/api/v1/admin/private-media/${digest}/file` : null
}

async function previewFor(mediaRoot: string, store: MediaStore, file: ResolvedLibraryFile): Promise<string> {
  if (store === 'private') return privateMediaPreviewUrl(file.relative) ?? file.url
  if (!/\.webp$/i.test(file.relative)) return file.url
  const derivative = galleryMediaVariantPath(file.relative, 960)
  const absolute = path.join(path.resolve(mediaRoot), ...derivative.split('/'))
  const exists = await lstat(absolute).then(() => true, () => false)
  return exists ? `/media/${derivative}` : file.url
}

async function imageDimensions(file: string): Promise<{ width: number | null; height: number | null }> {
  try {
    // Read through a buffer so Windows never keeps a file handle open for the
    // sharp worker while a later delete or test cleanup runs.
    const metadata = await sharp(await readFile(file), { limitInputPixels: 40_000_000, animated: false }).metadata()
    return { width: metadata.width ?? null, height: metadata.height ?? null }
  } catch {
    // SVG without intrinsic dimensions is still a valid library item.
    return { width: null, height: null }
  }
}

export async function findLibraryReferences(
  url: string,
  scanRoots: MediaScanRoot[],
): Promise<MediaLibraryReference[]> {
  const target = normalizeMediaUrl(url) ?? url
  const references: MediaLibraryReference[] = []
  for (const { store, root, files, onlyFiles } of scanRoots) {
    for (const file of await referenceFilesFor({ root, files, onlyFiles })) {
      const content = await readFile(file, 'utf8')
      if (extractContentMediaUrls(file, content).has(target)) {
        references.push({ store, file: path.relative(root, file).split(path.sep).join('/') })
      }
    }
  }
  return references
}

export async function describeLibraryItem(options: {
  mediaRoot: string
  store: MediaStore
  url: string
  metadataPath: string
  scanRoots: MediaScanRoot[]
}): Promise<MediaLibraryDetail> {
  const file = await resolveLibraryFile(options.mediaRoot, options.store, options.url)
  const [metadata, dimensions, preview, references] = await Promise.all([
    readMediaMetadata(options.metadataPath),
    imageDimensions(file.absolute),
    previewFor(options.mediaRoot, options.store, file),
    findLibraryReferences(file.url, options.scanRoots),
  ])
  const saved = metadata[file.url] ?? { alt: '', caption: '' }
  return {
    url: file.url,
    preview,
    bytes: file.bytes,
    modifiedAt: file.modifiedAt,
    width: dimensions.width,
    height: dimensions.height,
    alt: saved.alt,
    caption: saved.caption,
    references,
  }
}

export async function scanLibraryUsage(
  entries: MediaLibraryEntry[],
  scanRoots: MediaScanRoot[],
): Promise<MediaLibraryUsage> {
  const documents: Array<{ store: MediaReferenceStore; file: string; urls: Set<string> }> = []
  for (const { store, root, files, onlyFiles } of scanRoots) {
    for (const file of await referenceFilesFor({ root, files, onlyFiles })) {
      const content = await readFile(file, 'utf8')
      documents.push({
        store,
        file: path.relative(root, file).split(path.sep).join('/'),
        urls: extractContentMediaUrls(file, content),
      })
    }
  }

  const scanned = documents
  const references: Record<string, MediaLibraryReference[]> = {}
  const orphans: string[] = []
  for (const entry of entries) {
    const target = normalizeMediaUrl(entry.url) ?? entry.url
    const found: MediaLibraryReference[] = []
    for (const document of scanned) {
      if (document.urls.has(target)) {
        found.push({ store: document.store, file: document.file })
      }
    }
    if (found.length > 0) references[entry.url] = found
    else orphans.push(entry.url)
  }

  return { total: entries.length, orphanCount: orphans.length, orphans, references }
}

async function removeEmptyParents(start: string, root: string) {
  let directory = path.dirname(start)
  while (directory !== root && directory.startsWith(root + path.sep)) {
    const removed = await rmdir(directory).then(() => true, () => false)
    if (!removed) return
    directory = path.dirname(directory)
  }
}

export async function deleteLibraryItems(options: {
  mediaRoot: string
  store: MediaStore
  urls: string[]
  metadataPath: string
  scanRoots: MediaScanRoot[]
}): Promise<MediaDeleteResult> {
  const skipped: MediaDeleteSkip[] = []
  const resolved: ResolvedLibraryFile[] = []
  const root = await realpath(options.mediaRoot).catch(() => null)
  if (!root) throw new MediaError('Media not found', 404)

  for (const url of options.urls) {
    try {
      const file = await resolveLibraryFile(options.mediaRoot, options.store, url)
      if (GALLERY_VARIANT_FILE.test(file.relative)) {
        skipped.push({ url, reason: 'derivative' })
        continue
      }
      resolved.push(file)
    } catch (error) {
      skipped.push({ url, reason: error instanceof MediaError && error.statusCode === 404 ? 'not-found' : 'invalid' })
    }
  }

  const entries = resolved.map((file) => ({
    url: file.url,
    preview: file.url,
    bytes: file.bytes,
    modifiedAt: file.modifiedAt,
  }))
  const usage = await scanLibraryUsage(entries, options.scanRoots)

  const deleted: string[] = []
  for (const file of resolved) {
    const references = usage.references[file.url]
    if (references && references.length > 0) {
      skipped.push({ url: file.url, reason: 'referenced', references })
      continue
    }
    try {
      await unlink(file.absolute)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        skipped.push({ url: file.url, reason: 'not-found' })
        continue
      }
      throw error
    }
    if (options.store === 'public' && /\.webp$/i.test(file.relative)) {
      for (const edge of GALLERY_MEDIA_EDGES) {
        const variant = galleryMediaVariantPath(file.relative, edge)
        await unlink(path.join(root, ...variant.split('/'))).catch((error: unknown) => {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        })
      }
    }
    await removeEmptyParents(file.absolute, root)
    deleted.push(file.url)
  }

  await deleteMediaMetadataKeys(options.metadataPath, deleted)
  return { deleted, skipped }
}

/** Total bytes of files under the media root, including generated derivatives. */
export async function mediaRootBytes(mediaRoot: string): Promise<number> {
  const root = await realpath(mediaRoot).catch(() => null)
  if (!root) return 0
  let total = 0

  async function walk(directory: string, depth: number) {
    const children = await readdir(directory, { withFileTypes: true }).catch(() => [])
    for (const child of children) {
      if (child.isSymbolicLink()) continue
      const full = path.join(directory, child.name)
      if (child.isDirectory()) {
        if (depth < 3) await walk(full, depth + 1)
        continue
      }
      if (!child.isFile()) continue
      const info = await stat(full).catch(() => null)
      if (info) total += info.size
    }
  }

  await walk(root, 0)
  return total
}
