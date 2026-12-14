import { lstatSync, readFileSync } from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { DEFAULT_SITE_SETTINGS, siteSettingsSchema, type SiteSettings } from '@northframe/content/site'

const MAX_SETTINGS_BYTES = 64 * 1024

export function resolveSiteSettingsPath(env: Record<string, string | undefined> = process.env): string {
  if (env.NORTHFRAME_SITE_SETTINGS_PATH) return path.resolve(env.NORTHFRAME_SITE_SETTINGS_PATH)
  const contentRoot = path.resolve(
    env.NORTHFRAME_PUBLIC_CONTENT_ROOT
      ?? path.join(process.cwd(), '..', '..', 'examples', 'content', 'public'),
  )
  return path.join(path.dirname(contentRoot), 'site.yaml')
}

/** Node/build-only: settings are baked into HTML/XML, never fetched at runtime. */
export function readSiteSettingsFile(filePath: string): SiteSettings {
  let source: string
  try {
    const info = lstatSync(filePath)
    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error('Site settings must be a regular file, not a symbolic link')
    }
    if (info.size > MAX_SETTINGS_BYTES) throw new Error('Site settings exceed the 64 KiB limit')
    source = readFileSync(filePath, 'utf8')
    if (Buffer.byteLength(source, 'utf8') > MAX_SETTINGS_BYTES) {
      throw new Error('Site settings exceed the 64 KiB limit')
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(DEFAULT_SITE_SETTINGS)
    throw error
  }

  const document = YAML.parseDocument(source, { uniqueKeys: true, strict: true, schema: 'core' })
  if (document.errors.length > 0) {
    throw new Error(`Invalid site settings: ${document.errors[0]?.message ?? 'invalid YAML'}`)
  }
  const parsed = siteSettingsSchema.safeParse(document.toJS({ maxAliasCount: 16 }))
  if (!parsed.success) {
    const details = parsed.error.issues.slice(0, 6).map((issue) => (
      `${issue.path.join('.') || 'settings'}: ${issue.message}`
    )).join('; ')
    throw new Error(`Invalid site settings: ${details}`)
  }
  return parsed.data
}

export const siteSettingsPath = resolveSiteSettingsPath()
export const siteSettings = readSiteSettingsFile(siteSettingsPath)

/** Backwards-compatible shape used by metadata, RSS, robots and sitemap. */
export const site = {
  name: siteSettings.identity.name,
  engine: 'Northframe',
  description: siteSettings.identity.description,
  url: process.env.NORTHFRAME_SITE_URL ?? 'http://localhost:3000',
}
