import { isIP } from 'node:net'
import path from 'node:path'
import { z } from 'zod'
import { parsePasswordHash } from './password'

const port = z.coerce.number().int().min(1).max(65535)
const trustProxy = z.string().default('false').transform((value, context) => {
  if (value === 'false') return false
  const addresses = value.split(',').map((address) => address.trim()).filter(Boolean)
  if (addresses.length > 0 && addresses.every((address) => isIP(address) !== 0)) return addresses
  context.addIssue({ code: 'custom', message: 'Use false or comma-separated exact proxy IP addresses' })
  return z.NEVER
})

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NORTHFRAME_SERVICE_HOST: z.string().min(1).default('127.0.0.1'),
  NORTHFRAME_SERVICE_PORT: port.default(4100),
  NORTHFRAME_PUBLIC_CONTENT_ROOT: z.string().optional(),
  NORTHFRAME_SITE_SETTINGS_PATH: z.string().optional(),
  NORTHFRAME_PRIVATE_CONTENT_ROOT: z.string().optional(),
  NORTHFRAME_DRAFTS_ROOT: z.string().optional(),
  NORTHFRAME_STORAGE_ROOT: z.string().optional(),
  NORTHFRAME_MEDIA_ROOT: z.string().optional(),
  NORTHFRAME_PRIVATE_MEDIA_ROOT: z.string().optional(),
  NORTHFRAME_WEB_OUTPUT_ROOT: z.string().optional(),
  NORTHFRAME_ADMIN_OUTPUT_ROOT: z.string().optional(),
  NORTHFRAME_SERVE_ADMIN_STATIC: z.enum(['true', 'false']).optional(),
  NORTHFRAME_PUBLIC_ORIGIN: z.url().default('http://localhost:3000'),
  NORTHFRAME_ADMIN_ORIGIN: z.url().optional(),
  NORTHFRAME_MCP_ENABLED: z.enum(['true', 'false']).default('false'),
  NORTHFRAME_MCP_TOKEN_PEPPER: z.string().max(512).optional(),
  NORTHFRAME_MCP_ORIGIN: z.url().optional(),
  NORTHFRAME_BACKUP_SCHEDULE_HOURS: z.coerce.number().int().min(0).max(168).optional(),
  NORTHFRAME_BACKUP_RETENTION: z.coerce.number().int().min(1).max(100).default(7),
  NORTHFRAME_ALLOWED_HOSTS: z.string().optional(),
  NORTHFRAME_TRUST_PROXY: trustProxy,
  NORTHFRAME_ADMIN_USERNAME: z.string().trim().max(64).default(''),
  NORTHFRAME_ADMIN_PASSWORD_HASH: z.string().max(2048).default(''),
})

function absoluteFromWorkspace(value: string | undefined, fallback: string) {
  return path.resolve(value ?? path.join(process.cwd(), fallback))
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = environmentSchema.parse(env)
  const production = parsed.NODE_ENV === 'production'
  const publicOrigin = new URL(parsed.NORTHFRAME_PUBLIC_ORIGIN)
  if (production && publicOrigin.protocol !== 'https:') {
    throw new Error('NORTHFRAME_PUBLIC_ORIGIN must use HTTPS in production')
  }
  if (publicOrigin.username || publicOrigin.password || publicOrigin.search || publicOrigin.hash) {
    throw new Error('NORTHFRAME_PUBLIC_ORIGIN cannot contain credentials, query parameters, or fragments')
  }

  const allowedHosts = new Set(
    (parsed.NORTHFRAME_ALLOWED_HOSTS?.split(',') ?? [publicOrigin.hostname, 'localhost', '127.0.0.1', '::1'])
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  )

  const authConfigured = Boolean(parsed.NORTHFRAME_ADMIN_USERNAME || parsed.NORTHFRAME_ADMIN_PASSWORD_HASH)
  if (authConfigured && (!parsed.NORTHFRAME_ADMIN_USERNAME || !parsed.NORTHFRAME_ADMIN_PASSWORD_HASH)) {
    throw new Error('Admin username and password hash must be configured together')
  }
  if (authConfigured) {
    parsePasswordHash(parsed.NORTHFRAME_ADMIN_PASSWORD_HASH)
    if (!/^[a-zA-Z0-9_.-]+$/.test(parsed.NORTHFRAME_ADMIN_USERNAME)) {
      throw new Error('Admin username contains unsupported characters')
    }
  }

  const adminOrigin = parsed.NORTHFRAME_ADMIN_ORIGIN ? new URL(parsed.NORTHFRAME_ADMIN_ORIGIN) : null
  if (adminOrigin) {
    if (production && adminOrigin.protocol !== 'https:') {
      throw new Error('NORTHFRAME_ADMIN_ORIGIN must use HTTPS in production')
    }
    if (adminOrigin.username || adminOrigin.password || adminOrigin.search || adminOrigin.hash) {
      throw new Error('NORTHFRAME_ADMIN_ORIGIN cannot contain credentials, query parameters, or fragments')
    }
    if (adminOrigin.hostname === publicOrigin.hostname) {
      throw new Error('Admin and public origins must use different hostnames because cookies ignore ports')
    }
    allowedHosts.add(adminOrigin.hostname.toLowerCase())
  }
  if (authConfigured && !adminOrigin) {
    throw new Error('NORTHFRAME_ADMIN_ORIGIN is required when admin authentication is configured')
  }

  const mcpEnabled = parsed.NORTHFRAME_MCP_ENABLED === 'true'
  const mcpTokenPepper = parsed.NORTHFRAME_MCP_TOKEN_PEPPER && parsed.NORTHFRAME_MCP_TOKEN_PEPPER.length > 0
    ? parsed.NORTHFRAME_MCP_TOKEN_PEPPER
    : null
  if (mcpTokenPepper && (mcpTokenPepper.length < 32 || mcpTokenPepper.length > 512)) {
    throw new Error('NORTHFRAME_MCP_TOKEN_PEPPER must contain 32-512 characters')
  }
  if (mcpEnabled && !mcpTokenPepper) {
    throw new Error('NORTHFRAME_MCP_TOKEN_PEPPER is required when MCP is enabled')
  }
  const mcpOrigin = parsed.NORTHFRAME_MCP_ORIGIN ? new URL(parsed.NORTHFRAME_MCP_ORIGIN) : null
  if (mcpOrigin) {
    if (production && mcpOrigin.protocol !== 'https:') {
      throw new Error('NORTHFRAME_MCP_ORIGIN must use HTTPS in production')
    }
    if (mcpOrigin.username || mcpOrigin.password || mcpOrigin.search || mcpOrigin.hash) {
      throw new Error('NORTHFRAME_MCP_ORIGIN cannot contain credentials, query parameters, or fragments')
    }
    if (mcpOrigin.hostname === publicOrigin.hostname) {
      throw new Error('MCP and public origins must use different hostnames')
    }
    allowedHosts.add(mcpOrigin.hostname.toLowerCase())
  }

  if (mcpEnabled && !adminOrigin && !mcpOrigin) {
    throw new Error('NORTHFRAME_ADMIN_ORIGIN or NORTHFRAME_MCP_ORIGIN is required when MCP is enabled')
  }

  // Production defaults to a daily automatic backup; development/test stay off
  // unless explicitly enabled. Setting the hours variable to 0 disables it.
  const backupScheduleHours = parsed.NORTHFRAME_BACKUP_SCHEDULE_HOURS ?? (production ? 24 : 0)
  const backupSchedule = {
    enabled: backupScheduleHours > 0,
    intervalHours: backupScheduleHours,
    retention: parsed.NORTHFRAME_BACKUP_RETENTION,
  }

  const publicContentRoot = absoluteFromWorkspace(
    parsed.NORTHFRAME_PUBLIC_CONTENT_ROOT,
    path.join('..', '..', 'examples', 'content', 'public'),
  )
  const siteSettingsPath = parsed.NORTHFRAME_SITE_SETTINGS_PATH
    ? path.resolve(parsed.NORTHFRAME_SITE_SETTINGS_PATH)
    : path.join(path.dirname(publicContentRoot), 'site.yaml')
  // apps/service/src (dev/tests) or apps/service/dist (bundled) → app root.
  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..')
  const storageRoot = absoluteFromWorkspace(parsed.NORTHFRAME_STORAGE_ROOT, path.join('..', '..', 'storage'))
  const mediaRoot = parsed.NORTHFRAME_MEDIA_ROOT
    ? path.resolve(parsed.NORTHFRAME_MEDIA_ROOT)
    : path.join(storageRoot, 'media')
  const privateMediaRoot = parsed.NORTHFRAME_PRIVATE_MEDIA_ROOT
    ? path.resolve(parsed.NORTHFRAME_PRIVATE_MEDIA_ROOT)
    : path.join(storageRoot, 'private-media')
  // Drafts default to the ignored real-content tree, never the synthetic
  // examples/content/drafts canary fixtures.
  const draftsRoot = absoluteFromWorkspace(parsed.NORTHFRAME_DRAFTS_ROOT, path.join('..', '..', 'content', 'drafts'))
  const privateContentRoot = absoluteFromWorkspace(parsed.NORTHFRAME_PRIVATE_CONTENT_ROOT, path.join('..', '..', 'content', 'private'))
  const webOutputRoot = absoluteFromWorkspace(parsed.NORTHFRAME_WEB_OUTPUT_ROOT, path.join('..', 'web', 'out'))
  const adminOutputRoot = absoluteFromWorkspace(parsed.NORTHFRAME_ADMIN_OUTPUT_ROOT, path.join('..', 'admin', 'dist'))
  function contains(parent: string, candidate: string) {
    const relative = path.relative(path.resolve(parent), path.resolve(candidate))
    return relative === '' || (
      relative !== '..'
      && !relative.startsWith(`..${path.sep}`)
      && !path.isAbsolute(relative)
    )
  }
  // A static root that contains the repository/app sources would publish .env
  // files and source trees. The default child (apps/web/out) stays allowed.
  for (const forbiddenAncestor of [
    repoRoot,
    path.join(repoRoot, 'apps'),
    path.join(repoRoot, 'apps', 'web'),
  ]) {
    if (contains(webOutputRoot, forbiddenAncestor)) {
      throw new Error('NORTHFRAME_WEB_OUTPUT_ROOT cannot contain the repository or application source tree')
    }
  }
  if (contains(webOutputRoot, adminOutputRoot)) {
    throw new Error('NORTHFRAME_ADMIN_OUTPUT_ROOT must be outside NORTHFRAME_WEB_OUTPUT_ROOT')
  }
  for (const [label, root] of [
    ['NORTHFRAME_STORAGE_ROOT', storageRoot],
    ['NORTHFRAME_MEDIA_ROOT', mediaRoot],
    ['NORTHFRAME_PRIVATE_MEDIA_ROOT', privateMediaRoot],
    ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
    ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
    ['NORTHFRAME_SITE_SETTINGS_PATH', siteSettingsPath],
  ] as const) {
    const relativeToWeb = path.relative(webOutputRoot, root)
    if (!relativeToWeb.startsWith('..') && !path.isAbsolute(relativeToWeb)) {
      throw new Error(`${label} must be outside NORTHFRAME_WEB_OUTPUT_ROOT`)
    }
  }
  // Drafts must never become public build input, not even by misconfiguration.
  const draftsRelativeToPublic = path.relative(publicContentRoot, draftsRoot)
  if (!draftsRelativeToPublic.startsWith('..') && !path.isAbsolute(draftsRelativeToPublic)) {
    throw new Error('NORTHFRAME_DRAFTS_ROOT must be outside NORTHFRAME_PUBLIC_CONTENT_ROOT')
  }
  const privateRelativeToPublic = path.relative(publicContentRoot, privateContentRoot)
  if (!privateRelativeToPublic.startsWith('..') && !path.isAbsolute(privateRelativeToPublic)) {
    throw new Error('NORTHFRAME_PRIVATE_CONTENT_ROOT must be outside NORTHFRAME_PUBLIC_CONTENT_ROOT')
  }
  // Settings are public build input and must never point into drafts/private
  // content, even when an operator overrides the path explicitly.
  for (const [label, root] of [
    ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
    ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
    ['NORTHFRAME_PUBLIC_CONTENT_ROOT', publicContentRoot],
  ] as const) {
    const relative = path.relative(root, siteSettingsPath)
    if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
      throw new Error(`NORTHFRAME_SITE_SETTINGS_PATH must be outside ${label}`)
    }
  }

  return {
    environment: parsed.NODE_ENV,
    production,
    repoRoot,
    host: parsed.NORTHFRAME_SERVICE_HOST,
    port: parsed.NORTHFRAME_SERVICE_PORT,
    trustProxy: parsed.NORTHFRAME_TRUST_PROXY,
    publicOrigin: publicOrigin.origin,
    adminOrigin: adminOrigin?.origin ?? null,
    mcpEnabled,
    mcpTokenPepper,
    mcpOrigin: mcpOrigin?.origin ?? null,
    backupSchedule,
    secureCookies: production,
    admin: {
      configured: authConfigured,
      username: parsed.NORTHFRAME_ADMIN_USERNAME,
      passwordHash: parsed.NORTHFRAME_ADMIN_PASSWORD_HASH,
    },
    allowedHosts,
    publicContentRoot,
    siteSettingsPath,
    draftsRoot,
    privateContentRoot,
    storageRoot,
    mediaRoot,
    privateMediaRoot,
    webOutputRoot,
    adminOutputRoot,
    serveAdminStatic: parsed.NORTHFRAME_SERVE_ADMIN_STATIC
      ? parsed.NORTHFRAME_SERVE_ADMIN_STATIC === 'true'
      : production,
  }
}

export type AppConfig = ReturnType<typeof loadConfig>
