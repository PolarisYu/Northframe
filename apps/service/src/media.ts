import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp, { type Metadata, type OutputInfo } from 'sharp'

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
export const MAX_MEDIA_EDGE = 2560
export const GALLERY_MEDIA_EDGES = [960, 1600] as const
const MAX_INPUT_PIXELS = 40_000_000
const WEBP_QUALITY = 82
const WEBP_EFFORT = 4
// Display derivatives are re-encoded at a lighter setting than originals;
// 960/1600 cards are the main image weight on the home/archive pages.
const GALLERY_WEBP_QUALITY = 72
const GALLERY_WEBP_EFFORT = 6
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'gif'])

export class MediaError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'MediaError'
  }
}

export interface ProcessedImage {
  data: Buffer
  width: number
  height: number
  bytes: number
  originalBytes: number
  sourceFormat: string
}

export interface StoredImage {
  relativePath: string
  url: string
  digest: string
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length === 0) throw new MediaError('Empty image file')
  if (input.length > MAX_UPLOAD_BYTES) throw new MediaError('Image exceeds the upload limit', 413)

  let metadata: Metadata
  try {
    metadata = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false }).metadata()
  } catch {
    throw new MediaError('Unsupported or corrupt image', 415)
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new MediaError('Only JPEG, PNG, WebP, AVIF and static GIF images are allowed', 415)
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new MediaError('Animated images are not supported', 415)
  }
  if (!metadata.width || !metadata.height) {
    throw new MediaError('Image dimensions are unavailable', 415)
  }

  let output: Buffer
  let info: OutputInfo
  try {
    const result = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .rotate()
      .resize({
        width: MAX_MEDIA_EDGE,
        height: MAX_MEDIA_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
      .toBuffer({ resolveWithObject: true })
    output = result.data
    info = result.info
  } catch {
    throw new MediaError('Unable to process image', 422)
  }

  return {
    data: output,
    width: info.width,
    height: info.height,
    bytes: output.length,
    originalBytes: input.length,
    sourceFormat: metadata.format,
  }
}

async function fileExists(filePath: string) {
  try {
    await lstat(filePath)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function writeMediaFile(mediaRoot: string, relativePath: string, data: Buffer) {
  const segments = relativePath.split('/')
  if (!relativePath || relativePath.includes('\\') || path.posix.isAbsolute(relativePath)
    || segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new MediaError('Invalid media path')
  }
  const root = path.resolve(mediaRoot)
  await mkdir(root, { recursive: true, mode: 0o755 })
  const directory = path.join(root, ...relativePath.split('/').slice(0, -1))
  await mkdir(directory, { recursive: true, mode: 0o755 })

  // Reject directory-level symlink escapes before writing.
  const realRoot = await realpath(root)
  const realDirectory = await realpath(directory)
  if (realDirectory !== realRoot && !realDirectory.startsWith(realRoot + path.sep)) {
    throw new MediaError('Invalid media path')
  }

  const target = path.join(realDirectory, path.posix.basename(relativePath))
  if (!target.startsWith(realDirectory + path.sep)) throw new MediaError('Invalid media path')
  if (await fileExists(target)) return

  const temporary = path.join(realDirectory, `.${path.posix.basename(relativePath)}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o644 })
    try {
      await rename(temporary, target)
    } catch (error) {
      // Windows cannot atomically replace an existing file; reuse it.
      if (!(await fileExists(target))) throw error
    }
  } finally {
    await rm(temporary, { force: true })
  }
}

export async function storeProcessedImage(mediaRoot: string, data: Buffer): Promise<StoredImage> {
  const digest = createHash('sha256').update(data).digest('hex')
  const relativePath = path.posix.join(digest.slice(0, 2), digest.slice(2, 4), `${digest}.webp`)
  await writeMediaFile(mediaRoot, relativePath, data)
  return { relativePath, url: `/media/${relativePath}`, digest }
}

export function galleryMediaVariantPath(relativePath: string, edge: number) {
  if (!GALLERY_MEDIA_EDGES.includes(edge as (typeof GALLERY_MEDIA_EDGES)[number]) || !relativePath.toLowerCase().endsWith('.webp')) {
    throw new MediaError('Invalid gallery media variant')
  }
  return `${relativePath.slice(0, -5)}.gallery-${edge}.webp`
}

/** Gallery-only display derivatives; the content-addressed original stays intact. */
export async function storeGalleryMediaVariants(mediaRoot: string, relativePath: string, original: Buffer) {
  for (const edge of GALLERY_MEDIA_EDGES) {
    const variantPath = galleryMediaVariantPath(relativePath, edge)
    const absoluteVariant = path.join(path.resolve(mediaRoot), ...variantPath.split('/'))
    if (await fileExists(absoluteVariant)) continue
    const variant = await sharp(original, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: GALLERY_WEBP_QUALITY, effort: GALLERY_WEBP_EFFORT })
      .toBuffer()
    await writeMediaFile(mediaRoot, variantPath, variant)
  }
}

export interface MediaEntry {
  digest: string
  url: string
  bytes: number
  modifiedAt: string
}

/** Read-only inventory that also covers migrated media outside the CAS layout. */
export interface MediaLibraryEntry {
  url: string
  /** Smaller same-directory derivative for the picker grid, when available. */
  preview: string
  bytes: number
  modifiedAt: string
}

const LIBRARY_LIMIT = 2_000
const LIBRARY_EXTENSIONS = /\.(webp|jpe?g|png|gif|avif|svg)$/i
// Decoding a multi-megapixel original per grid cell stalls the picker; raster
// files without a 960 px derivative are only listed when they are small.
const LIBRARY_MAX_UNDERIVED_BYTES = 512 * 1024
// Derivatives are generated siblings, not separate library items; listing them
// would duplicate every photo and make an orphan scan lie about the original.
const GALLERY_VARIANT_FILE = /\.gallery-\d+\.webp$/i

export async function listMediaLibrary(mediaRoot: string): Promise<MediaLibraryEntry[]> {
  const canonicalRoot = await realpath(mediaRoot).catch(() => null)
  if (!canonicalRoot) return []
  const root: string = canonicalRoot
  const entries: MediaLibraryEntry[] = []

  async function walk(directory: string, depth: number) {
    if (entries.length >= LIBRARY_LIMIT) return
    const children = await readdir(directory, { withFileTypes: true }).catch(() => [])
    for (const child of children) {
      if (entries.length >= LIBRARY_LIMIT) return
      if (child.isSymbolicLink() || child.name.startsWith('.')) continue
      const full = path.join(directory, child.name)
      if (child.isDirectory()) {
        if (depth < 3) await walk(full, depth + 1)
        continue
      }
      if (!child.isFile() || !LIBRARY_EXTENSIONS.test(child.name)) continue
      if (GALLERY_VARIANT_FILE.test(child.name)) continue
      const info = await stat(full).catch(() => null)
      if (!info) continue

      const toUrl = (file: string) => `/media/${path.relative(root, file).split(path.sep).join('/')}`
      const isSvg = /\.svg$/i.test(child.name)
      const derivative = /\.webp$/i.test(child.name)
        ? full.replace(/\.webp$/i, '.gallery-960.webp')
        : null
      const hasDerivative = derivative ? await lstat(derivative).then(() => true, () => false) : false

      if (!isSvg && !hasDerivative && info.size > LIBRARY_MAX_UNDERIVED_BYTES) continue
      entries.push({
        url: toUrl(full),
        preview: hasDerivative && derivative ? toUrl(derivative) : toUrl(full),
        bytes: info.size,
        modifiedAt: info.mtime.toISOString(),
      })
    }
  }

  await walk(root, 0)
  return entries.sort((a, b) => b.bytes - a.bytes)
}

export interface MediaReference {
  store: 'public' | 'drafts' | 'private'
  file: string
}

const DIGEST_PATTERN = /^[a-f0-9]{64}$/
const MEDIA_FILENAME = /^([a-f0-9]{64})\.webp$/
const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024

export async function listMedia(mediaRoot: string): Promise<MediaEntry[]> {
  await mkdir(mediaRoot, { recursive: true, mode: 0o755 })
  const root = await realpath(mediaRoot)
  const entries: MediaEntry[] = []
  for (const ab of await readdir(root, { withFileTypes: true })) {
    if (!ab.isDirectory() || !/^[a-f0-9]{2}$/.test(ab.name)) continue
    for (const cd of await readdir(path.join(root, ab.name), { withFileTypes: true })) {
      if (!cd.isDirectory() || !/^[a-f0-9]{2}$/.test(cd.name)) continue
      const directory = path.join(root, ab.name, cd.name)
      for (const file of await readdir(directory, { withFileTypes: true })) {
        if (!file.isFile()) continue
        const digest = MEDIA_FILENAME.exec(file.name)?.[1]
        if (!digest) continue
        const info = await stat(path.join(directory, file.name))
        entries.push({
          digest,
          url: `/media/${ab.name}/${cd.name}/${digest}.webp`,
          bytes: info.size,
          modifiedAt: info.mtime.toISOString(),
        })
      }
    }
  }
  entries.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
  return entries
}

export async function markdownFilesUnder(root: string): Promise<string[]> {
  const found: string[] = []
  async function walk(directory: string) {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    })
    if (!entries) return
    for (const entry of entries) {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        const info = await stat(full)
        if (info.size <= MAX_MARKDOWN_BYTES) found.push(full)
      }
    }
  }
  await walk(root)
  return found
}

/** Locate every Markdown reference to a media digest in public posts and drafts. */
export async function findMediaReferences(
  digest: string,
  stores: Array<{ store: MediaReference['store']; root: string }>,
): Promise<MediaReference[]> {
  const references: MediaReference[] = []
  const needle = `${digest}.webp`
  for (const { store, root } of stores) {
    for (const file of await markdownFilesUnder(root)) {
      const content = await readFile(file, 'utf8')
      if (content.includes(needle)) {
        references.push({ store, file: path.relative(root, file) })
      }
    }
  }
  return references
}

const MEDIA_RELATIVE = /^([a-f0-9]{2})\/([a-f0-9]{2})\/([a-f0-9]{64})\.webp$/

/**
 * Resolve `<ab>/<cd>/<digest>.webp` inside a media root without following
 * symlinks out of it. Returns the absolute path of a regular file, else null.
 */
export async function resolveMediaFile(mediaRoot: string, relativePath: string): Promise<string | null> {
  const match = MEDIA_RELATIVE.exec(relativePath)
  if (!match) return null
  const root = await realpath(mediaRoot).catch(() => null)
  if (!root) return null
  const target = path.join(root, match[1] ?? '', match[2] ?? '', `${match[3]}.webp`)
  const info = await lstat(target).catch(() => null)
  if (!info || !info.isFile() || info.isSymbolicLink()) return null
  const realTarget = await realpath(target).catch(() => null)
  if (!realTarget || !realTarget.startsWith(root + path.sep)) return null
  return realTarget
}

export function mediaDigestFromRelativePath(relativePath: string) {
  return MEDIA_RELATIVE.exec(relativePath)?.[3] ?? null
}

export async function deleteMedia(mediaRoot: string, digest: string): Promise<void> {  if (!DIGEST_PATTERN.test(digest)) throw new MediaError('Invalid media digest')
  const root = await realpath(mediaRoot)
  const relativePath = path.posix.join(digest.slice(0, 2), digest.slice(2, 4), `${digest}.webp`)
  const target = path.join(root, ...relativePath.split('/'))
  const directory = path.dirname(target)
  const realDirectory = await realpath(directory).catch(() => null)
  if (!realDirectory || (realDirectory !== root && !realDirectory.startsWith(root + path.sep))) {
    throw new MediaError('Media not found', 404)
  }
  const info = await lstat(target).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  })
  if (!info) throw new MediaError('Media not found', 404)
  if (!info.isFile() || info.isSymbolicLink()) throw new MediaError('Media path is not a regular file')
  // Delete derivatives first so a failure cannot strand them without an original.
  for (const edge of GALLERY_MEDIA_EDGES) {
    const variant = path.join(root, ...galleryMediaVariantPath(relativePath, edge).split('/'))
    await unlink(variant).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    })
  }
  await unlink(target)
  // Remove the cd/ab directories only when they are empty; never recursive.
  await rmdir(realDirectory).catch(() => undefined)
  await rmdir(path.dirname(realDirectory)).catch(() => undefined)
}
