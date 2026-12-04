import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp, { type Metadata, type OutputInfo } from 'sharp'

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
export const MAX_MEDIA_EDGE = 2560
const MAX_INPUT_PIXELS = 40_000_000
const WEBP_QUALITY = 82
const WEBP_EFFORT = 4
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

export async function storeProcessedImage(mediaRoot: string, data: Buffer): Promise<StoredImage> {
  const digest = createHash('sha256').update(data).digest('hex')
  const relativePath = path.posix.join(digest.slice(0, 2), digest.slice(2, 4), `${digest}.webp`)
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

  const target = path.join(realDirectory, `${digest}.webp`)
  if (!target.startsWith(realDirectory + path.sep)) throw new MediaError('Invalid media path')

  if (await fileExists(target)) {
    return { relativePath, url: `/media/${relativePath}`, digest }
  }

  const temporary = path.join(realDirectory, `.${digest}.${randomUUID()}.tmp`)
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

  return { relativePath, url: `/media/${relativePath}`, digest }
}
