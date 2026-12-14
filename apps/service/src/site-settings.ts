import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import YAML from 'yaml'
import { DEFAULT_SITE_SETTINGS, siteSettingsSchema, type SiteSettings } from '@northframe/content'

const MAX_SETTINGS_BYTES = 64 * 1024

export class SiteSettingsError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'SiteSettingsError'
  }
}

export class SiteSettingsConflictError extends SiteSettingsError {
  constructor(readonly currentDigest: string | null) {
    super('Site settings changed on the server; reload before saving', 409)
    this.name = 'SiteSettingsConflictError'
  }
}

export interface SiteSettingsDocument {
  settings: SiteSettings
  yaml: string
  digest: string | null
  exists: boolean
}

const queues = new Map<string, Promise<unknown>>()

function serialized<T>(filePath: string, operation: () => Promise<T>): Promise<T> {
  const key = path.resolve(filePath)
  const previous = queues.get(key) ?? Promise.resolve()
  const result = previous.catch(() => undefined).then(operation)
  const tracked = result.catch(() => undefined)
  queues.set(key, tracked)
  void tracked.finally(() => {
    if (queues.get(key) === tracked) queues.delete(key)
  })
  return result
}

function digestOf(data: string | Buffer) {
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

async function realDirectory(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o755 })
  const info = await lstat(directory)
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new SiteSettingsError('Settings storage must use real directories, not symbolic links')
  }
  return realpath(directory)
}

function parseYaml(source: string) {
  const document = YAML.parseDocument(source, {
    uniqueKeys: true,
    strict: true,
    schema: 'core',
  })
  if (document.errors.length > 0) {
    throw new SiteSettingsError(document.errors[0]?.message ?? 'Invalid site settings YAML')
  }
  return document.toJS({ maxAliasCount: 16 }) as unknown
}

function validateSettings(value: unknown): SiteSettings {
  const result = siteSettingsSchema.safeParse(value)
  if (!result.success) {
    const message = result.error.issues.slice(0, 6).map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join('.') : 'settings'
      return `${field}: ${issue.message}`
    }).join('; ')
    throw new SiteSettingsError(message || 'Invalid site settings')
  }
  return result.data
}

function canonicalYaml(settings: SiteSettings) {
  return YAML.stringify(settings, {
    aliasDuplicateObjects: false,
    defaultStringType: 'QUOTE_DOUBLE',
    defaultKeyType: 'PLAIN',
    lineWidth: 0,
  })
}

async function readUnlocked(filePath: string): Promise<SiteSettingsDocument> {
  const info = await lstat(filePath).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  })
  if (!info) {
    const settings = structuredClone(DEFAULT_SITE_SETTINGS)
    return { settings, yaml: canonicalYaml(settings), digest: null, exists: false }
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new SiteSettingsError('Site settings path is not a regular file')
  }
  if (info.size > MAX_SETTINGS_BYTES) {
    throw new SiteSettingsError('Site settings exceed the 64 KiB limit', 413)
  }
  const canonicalFile = await realpath(filePath)
  const parent = await realDirectory(path.dirname(filePath))
  if (!isWithin(parent, canonicalFile)) {
    throw new SiteSettingsError('Site settings path escapes its storage directory')
  }
  const data = await readFile(canonicalFile)
  if (data.length > MAX_SETTINGS_BYTES) {
    throw new SiteSettingsError('Site settings exceed the 64 KiB limit', 413)
  }
  const yaml = data.toString('utf8')
  const settings = validateSettings(parseYaml(yaml))
  return { settings, yaml: canonicalYaml(settings), digest: digestOf(data), exists: true }
}

export async function readSiteSettings(filePath: string): Promise<SiteSettingsDocument> {
  return serialized(filePath, () => readUnlocked(filePath))
}

export async function writeSiteSettings(
  filePath: string,
  input: unknown,
  expectedDigest: string | null,
): Promise<SiteSettingsDocument> {
  const settings = validateSettings(input)
  return serialized(filePath, async () => {
    const current = await readUnlocked(filePath)
    if (expectedDigest === null) {
      if (current.exists) throw new SiteSettingsConflictError(current.digest)
    } else if (!current.exists || current.digest !== expectedDigest) {
      throw new SiteSettingsConflictError(current.digest)
    }

    const yaml = canonicalYaml(settings)
    if (Buffer.byteLength(yaml, 'utf8') > MAX_SETTINGS_BYTES) {
      throw new SiteSettingsError('Site settings exceed the 64 KiB limit', 413)
    }
    const directory = await realDirectory(path.dirname(filePath))
    const target = path.join(directory, path.basename(filePath))
    if (!isWithin(directory, target)) throw new SiteSettingsError('Invalid site settings path')
    const temporary = path.join(directory, `.${path.basename(filePath)}.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, yaml, { flag: 'wx', mode: 0o644 })
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true })
    }
    return {
      settings,
      yaml,
      digest: digestOf(Buffer.from(yaml, 'utf8')),
      exists: true,
    }
  })
}
