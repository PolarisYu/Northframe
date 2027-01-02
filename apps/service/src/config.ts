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
  NORTHFRAME_DEMO_MODE: z.enum(['true', 'false']).default('false'),
  NORTHFRAME_DEMO_OWNER_KEY: z.string().max(512).optional(),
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
  NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(10_080).default(1_440),
  NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  NORTHFRAME_OIDC_ENABLED: z.enum(['true', 'false']).default('false'),
  NORTHFRAME_OIDC_ISSUER: z.string().max(512).optional(),
  NORTHFRAME_OIDC_CLIENT_ID: z.string().trim().max(200).default(''),
  NORTHFRAME_OIDC_CLIENT_SECRET: z.string().max(512).default(''),
  NORTHFRAME_OIDC_LABEL: z.string().trim().min(1).max(40).default('SSO'),
  NORTHFRAME_OIDC_SCOPES: z.string().trim().max(300).default('openid profile email'),
  NORTHFRAME_OIDC_REDIRECT_URI: z.string().max(512).optional(),
  NORTHFRAME_OIDC_ALLOWED_EMAILS: z.string().max(4000).default(''),
  NORTHFRAME_OIDC_ALLOWED_GROUPS: z.string().max(4000).default(''),
  NORTHFRAME_OIDC_GROUPS_CLAIM: z.string().trim().max(64).default('groups'),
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

  const demoMode = parsed.NORTHFRAME_DEMO_MODE === 'true'
  const demoOwnerKey = parsed.NORTHFRAME_DEMO_OWNER_KEY && parsed.NORTHFRAME_DEMO_OWNER_KEY.length > 0
    ? parsed.NORTHFRAME_DEMO_OWNER_KEY
    : null
  if (demoOwnerKey && demoOwnerKey.length < 16) {
    throw new Error('NORTHFRAME_DEMO_OWNER_KEY must contain at least 16 characters')
  }

  const idleTimeoutMinutes = parsed.NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES
  const absoluteTimeoutHours = parsed.NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS
  if (idleTimeoutMinutes * 60_000 > absoluteTimeoutHours * 3_600_000) {
    throw new Error('NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES cannot exceed NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS')
  }

  const oidcEnabled = parsed.NORTHFRAME_OIDC_ENABLED === 'true'
  const allowedEmails = parsed.NORTHFRAME_OIDC_ALLOWED_EMAILS
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  const allowedGroups = parsed.NORTHFRAME_OIDC_ALLOWED_GROUPS
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  let oidcIssuer: string | null = null
  let oidcRedirectUri: string | null = null
  let oidcScopes = parsed.NORTHFRAME_OIDC_SCOPES
  if (oidcEnabled) {
    if (!authConfigured || !adminOrigin) {
      throw new Error('OIDC requires configured admin authentication and NORTHFRAME_ADMIN_ORIGIN')
    }
    let parsedIssuer: URL
    try {
      parsedIssuer = new URL(parsed.NORTHFRAME_OIDC_ISSUER ?? '')
    } catch {
      throw new Error('NORTHFRAME_OIDC_ISSUER must be an absolute URL when OIDC is enabled')
    }
    if (production && parsedIssuer.protocol !== 'https:') {
      throw new Error('NORTHFRAME_OIDC_ISSUER must use HTTPS in production')
    }
    if (parsedIssuer.protocol !== 'https:' && parsedIssuer.protocol !== 'http:') {
      throw new Error('NORTHFRAME_OIDC_ISSUER must use HTTP or HTTPS')
    }
    if (parsedIssuer.username || parsedIssuer.password || parsedIssuer.search || parsedIssuer.hash) {
      throw new Error('NORTHFRAME_OIDC_ISSUER cannot contain credentials, query parameters, or fragments')
    }
    oidcIssuer = parsedIssuer.toString().replace(/\/+$/, '')
    if (!parsed.NORTHFRAME_OIDC_CLIENT_ID) {
      throw new Error('NORTHFRAME_OIDC_CLIENT_ID is required when OIDC is enabled')
    }
    if (allowedEmails.length === 0 && allowedGroups.length === 0) {
      throw new Error('Set NORTHFRAME_OIDC_ALLOWED_EMAILS or NORTHFRAME_OIDC_ALLOWED_GROUPS when OIDC is enabled')
    }
    const scopes = Array.from(new Set(oidcScopes.split(/\s+/).filter(Boolean)))
    if (!scopes.includes('openid')) {
      throw new Error('NORTHFRAME_OIDC_SCOPES must include openid')
    }
    oidcScopes = scopes.join(' ')
    const redirectRaw = parsed.NORTHFRAME_OIDC_REDIRECT_URI
      || `${adminOrigin.origin}/api/v1/auth/oidc/callback`
    let parsedRedirect: URL
    try {
      parsedRedirect = new URL(redirectRaw)
    } catch {
      throw new Error('NORTHFRAME_OIDC_REDIRECT_URI must be an absolute URL')
    }
    if (production && parsedRedirect.protocol !== 'https:') {
      throw new Error('NORTHFRAME_OIDC_REDIRECT_URI must use HTTPS in production')
    }
    if (parsedRedirect.username || parsedRedirect.password || parsedRedirect.search || parsedRedirect.hash) {
      throw new Error('NORTHFRAME_OIDC_REDIRECT_URI cannot contain credentials, query parameters, or fragments')
    }
    if (parsedRedirect.origin !== adminOrigin.origin) {
      throw new Error('NORTHFRAME_OIDC_REDIRECT_URI must use the configured admin origin')
    }
    oidcRedirectUri = parsedRedirect.toString()
  }
  if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(parsed.NORTHFRAME_OIDC_GROUPS_CLAIM)) {
    throw new Error('NORTHFRAME_OIDC_GROUPS_CLAIM contains unsupported characters')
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
  // Static roots must never expose state, content, other static stores, or app
  // sources. Defaults stay valid: media/private-media live under storage/ and
  // the admin build lives under apps/admin/dist inside the repository.
  const protectedRoots = [
    ['the repository', repoRoot],
    ['NORTHFRAME_STORAGE_ROOT', storageRoot],
    ['NORTHFRAME_PUBLIC_CONTENT_ROOT', publicContentRoot],
    ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
    ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
    ['NORTHFRAME_SITE_SETTINGS_PATH', siteSettingsPath],
    ['NORTHFRAME_WEB_OUTPUT_ROOT', webOutputRoot],
  ] as const
  for (const [label, root] of [
    ['NORTHFRAME_MEDIA_ROOT', mediaRoot],
    ['NORTHFRAME_PRIVATE_MEDIA_ROOT', privateMediaRoot],
    ['NORTHFRAME_ADMIN_OUTPUT_ROOT', adminOutputRoot],
  ] as const) {
    for (const [protectedLabel, protectedRoot] of protectedRoots) {
      if (contains(root, protectedRoot)) {
        throw new Error(`${label} must not contain ${protectedLabel}`)
      }
    }
  }
  const staticRoots = [
    ['NORTHFRAME_MEDIA_ROOT', mediaRoot],
    ['NORTHFRAME_PRIVATE_MEDIA_ROOT', privateMediaRoot],
    ['NORTHFRAME_ADMIN_OUTPUT_ROOT', adminOutputRoot],
  ] as const
  for (let first = 0; first < staticRoots.length; first += 1) {
    for (let second = first + 1; second < staticRoots.length; second += 1) {
      const [firstLabel, firstRoot] = staticRoots[first]!
      const [secondLabel, secondRoot] = staticRoots[second]!
      if (contains(firstRoot, secondRoot) || contains(secondRoot, firstRoot)) {
        throw new Error(`${firstLabel} and ${secondLabel} must not overlap`)
      }
    }
  }
  for (const [label, root, parentRoots] of [
    ['NORTHFRAME_MEDIA_ROOT', mediaRoot, [
      ['NORTHFRAME_PUBLIC_CONTENT_ROOT', publicContentRoot],
      ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
      ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
      ['NORTHFRAME_WEB_OUTPUT_ROOT', webOutputRoot],
    ]],
    ['NORTHFRAME_PRIVATE_MEDIA_ROOT', privateMediaRoot, [
      ['NORTHFRAME_PUBLIC_CONTENT_ROOT', publicContentRoot],
      ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
      ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
      ['NORTHFRAME_WEB_OUTPUT_ROOT', webOutputRoot],
    ]],
    ['NORTHFRAME_ADMIN_OUTPUT_ROOT', adminOutputRoot, [
      ['NORTHFRAME_STORAGE_ROOT', storageRoot],
      ['NORTHFRAME_PUBLIC_CONTENT_ROOT', publicContentRoot],
      ['NORTHFRAME_DRAFTS_ROOT', draftsRoot],
      ['NORTHFRAME_PRIVATE_CONTENT_ROOT', privateContentRoot],
      ['NORTHFRAME_WEB_OUTPUT_ROOT', webOutputRoot],
    ]],
  ] as const) {
    for (const [parentLabel, parentRoot] of parentRoots) {
      if (contains(parentRoot, root)) {
        throw new Error(`${label} must be outside ${parentLabel}`)
      }
    }
  }
  for (const sourceRoot of [
    repoRoot,
    path.join(repoRoot, 'apps'),
    path.join(repoRoot, 'apps', 'admin'),
    path.join(repoRoot, 'packages'),
  ]) {
    if (contains(adminOutputRoot, sourceRoot)) {
      throw new Error('NORTHFRAME_ADMIN_OUTPUT_ROOT cannot contain application source trees')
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
    demoMode,
    demoOwnerKey,
    backupSchedule,
    secureCookies: production,
    admin: {
      configured: authConfigured,
      username: parsed.NORTHFRAME_ADMIN_USERNAME,
      passwordHash: parsed.NORTHFRAME_ADMIN_PASSWORD_HASH,
      idleTimeoutMinutes,
      absoluteTimeoutHours,
    },
    oidc: {
      enabled: oidcEnabled,
      issuer: oidcIssuer ?? '',
      clientId: parsed.NORTHFRAME_OIDC_CLIENT_ID,
      clientSecret: parsed.NORTHFRAME_OIDC_CLIENT_SECRET,
      label: parsed.NORTHFRAME_OIDC_LABEL,
      scopes: oidcScopes,
      redirectUri: oidcRedirectUri ?? '',
      allowedEmails,
      allowedGroups,
      groupsClaim: parsed.NORTHFRAME_OIDC_GROUPS_CLAIM,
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
