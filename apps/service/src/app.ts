import { createHash, createHmac, randomBytes } from 'node:crypto'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import type { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import path from 'node:path'
import Fastify, { LogController, type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyFormbody from '@fastify/formbody'
import fastifyMultipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { loadPublicPosts, privateMetadataSchema, readPublicPost, slugSchema } from '@northframe/content'
import { loadConfig, type AppConfig } from './config'
import {
  DEMO_COMMENT_SUBMIT_DENIAL,
  DEMO_DRAFT_QUOTA_DENIAL,
  DEMO_MAX_DRAFTS,
  DEMO_OWNER_HEADER,
  demoDraftFilename,
  demoModeRestriction,
  demoOwnerAuthorized,
  isDemoDraftSlug,
} from './demo-mode'
import { AccountError, AuthService } from './auth'
import { OidcError } from './oidc'
import { WebAuthnError } from './webauthn'
import { openDatabase } from './database'
import { processImage, storeProcessedImage, storeGalleryMediaVariants, deleteMedia, findMediaReferences, listMedia, mediaDigestFromRelativePath, resolveMediaFile, MAX_UPLOAD_BYTES, MediaError } from './media'
import {
  deleteLibraryItems,
  describeLibraryItem,
  listMediaStore,
  mediaRootBytes,
  readMediaMetadata,
  resolveLibraryFile,
  saveMediaMetadata,
  scanLibraryUsage,
  type MediaScanRoot,
  type MediaStore,
} from './media-library'
import {
  deleteDraft,
  DraftConflictError,
  DraftError,
  listDrafts,
  MAX_DRAFT_BYTES,
  parseStrictDraftYaml,
  promoteDraftToPrivate,
  readDraft,
  removePublicPost,
  writeDraft,
} from './drafts'
import {
  ArticleConflictError,
  ArticleError,
  listArticleRevisions,
  promoteDraftToPublic,
  readArticle,
  readArticleRevision,
  restoreArticleRevision,
  trashArticle,
  unpublishArticle,
  writeArticle,
} from './articles'
import { BoundedRateLimiter } from './rate-limit'
import { McpApprovalError, McpApprovalService } from './mcp-approvals'
import { handleMcpRequest, type McpRuntime } from './mcp'
import { McpTokenError, McpTokenService } from './mcp-tokens'
import { PublishError, PublishManager } from './publish'
import {
  checkArticlePassword,
  articleReferencesPrivateMedia,
  hasValidGrant,
  issueGrant,
  loadPrivateArticle,
  grantCookieName,
  renderPrivateArticle,
  unlockPage,
} from './private'
import { hashArticlePassword } from './password'
import YAML from 'yaml'
import { installSecurityHooks, isPublicClientRequest, staticContentSecurityPolicy } from './security'
import {
  readSiteSettings,
  SiteSettingsConflictError,
  SiteSettingsError,
  writeSiteSettings,
} from './site-settings'
import {
  applyPendingDatabaseRestore,
  BackupError,
  createBackup,
  deleteBackup,
  listBackups,
  restoreBackup,
  verifyBackup,
  type BackupManifest,
} from './backup'
import { BackupScheduler } from './backup-schedule'
import {
  adminComment,
  assertSubmitTiming,
  COMMENT_GUESTBOOK_PAGE,
  COMMENT_MAX_PENDING,
  COMMENT_MAX_TOTAL,
  CommentError,
  matchesBlocklist,
  normalizeCommentInput,
  parseCommentId,
  publicComment,
  validateCommentPage,
  validateCommentStatus,
} from './comments'

function hostPattern(origin: string) {
  const hostname = new URL(origin).hostname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${hostname}(?::\\d{1,5})?$`, 'i')
}

function publicHostPattern(config: AppConfig) {
  const hosts = [new URL(config.publicOrigin).hostname]
  if (!config.production) hosts.push('localhost', '127.0.0.1', '::1')
  const escaped = hosts.map((host) => host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^(?:${escaped.join('|')})(?::\\d{1,5})?$`, 'i')
}

function applyStaticHeaders(
  reply: FastifyReply,
  filePath: string,
  root: string,
  immutablePrefix: string,
  extraScriptHashes: string[] = [],
  noStoreHtml = false,
  adminCsp = false,
) {
  const relative = path.relative(root, filePath)
    .split(path.sep).join('/')
    .replace(/\.(br|gz)$/i, '')
  // Precompressed responses hand us the .br/.gz sibling; the CSP must hash the
  // uncompressed HTML or the inline bootstrap scripts get blocked and the app
  // never hydrates (e.g. the theme toggle stops working).
  const uncompressed = filePath.replace(/\.(br|gz)$/i, '')
  if (relative.startsWith(immutablePrefix)) {
    reply.header('cache-control', 'public, max-age=31536000, immutable')
  } else if (relative.endsWith('.html')) {
    reply.header('cache-control', noStoreHtml ? 'no-store' : 'public, max-age=0, must-revalidate')
  } else {
    reply.header('cache-control', 'public, max-age=3600')
  }
  const contentSecurityPolicy = staticContentSecurityPolicy(uncompressed, extraScriptHashes, { admin: adminCsp })
  if (contentSecurityPolicy) reply.header('content-security-policy', contentSecurityPolicy)
}

export async function buildApp(
  env: NodeJS.ProcessEnv = process.env,
  options: { now?: () => number; publishBuildRunner?: import('./publish').PublishManagerOptions['buildRunner'] } = {},
) {
  const config = loadConfig(env)
  const app = Fastify({
    trustProxy: config.trustProxy,
    bodyLimit: 32 * 1024,
    logController: new LogController({ disableRequestLogging: true }),
    logger: config.environment === 'test' ? false : {
      level: 'info',
      redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-csrf-token"]'],
    },
  })
  await applyPendingDatabaseRestore(config.storageRoot)
  const database = openDatabase(config.storageRoot)
  let commentHashSalt = database.getMetadata('comment_hash_salt')
  if (!commentHashSalt) {
    commentHashSalt = randomBytes(32).toString('hex')
    database.setMetadata('comment_hash_salt', commentHashSalt)
  }
  const initialPublicPosts = await loadPublicPosts(config.publicContentRoot)
  let publicPageSlugs = new Set(initialPublicPosts.map((post) => post.metadata.slug))
  const clock = options.now ?? Date.now
  let publicPageCacheExpiresAt = clock() + 30_000
  let publicPageRefresh: Promise<void> | null = null
  let restorePending = false
  let restoreInProgress = false
  let manualBackupInProgress = false
  const authLimiter = new BoundedRateLimiter(2_000)
  const viewLimiter = new BoundedRateLimiter(10_000)
  const mediaLimiter = new BoundedRateLimiter(500)
  const draftLimiter = new BoundedRateLimiter(2_000)
  const articleLimiter = new BoundedRateLimiter(2_000)
  const privateLimiter = new BoundedRateLimiter(2_000)
  const commentLimiter = new BoundedRateLimiter(5_000)
  const mcpLimiter = new BoundedRateLimiter(1_000)
  const auth = new AuthService(config, database, authLimiter, options.now)
  const mcpTokens = new McpTokenService(config, database, clock)
  const mcpApprovals = new McpApprovalService(database, clock)
  const publish = new PublishManager({
    repoRoot: config.repoRoot,
    publicContentRoot: config.publicContentRoot,
    draftsRoot: config.draftsRoot,
    privateContentRoot: config.privateContentRoot,
    siteSettingsPath: config.siteSettingsPath,
    publicOrigin: config.publicOrigin,
    webOutputRoot: config.webOutputRoot,
    now: options.now,
    buildRunner: options.publishBuildRunner,
  })
  await publish.initialize()
  const mcpRuntime: McpRuntime = {
    config,
    tokens: mcpTokens,
    approvals: mcpApprovals,
    publish,
    limiter: mcpLimiter,
    now: clock,
    log: (entry) => app.log.info({ mcp: entry }, 'mcp tool call'),
    audit: (input) => database.recordAudit(input),
  }

  await app.register(fastifyCookie)
  await app.register(fastifyFormbody)
  await app.register(fastifyMultipart, {
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
      fields: 0,
      parts: 2,
      headerPairs: 100,
    },
  })
  installSecurityHooks(app, config)

  app.addHook('preHandler', async (request, reply) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return
    if (restoreInProgress) {
      return reply.code(503).header('retry-after', '5').send({
        error: '备份恢复进行中，请稍候再试。',
      })
    }
    if (!restorePending) return
    return reply.code(503).header('retry-after', '30').send({
      error: '备份已恢复，请重启服务后再继续写入。',
    })
  })

  app.setNotFoundHandler(async (request, reply) => {
    const notFoundPath = (request.url.split('?', 1)[0] ?? '')
    if ((request.method === 'GET' || request.method === 'HEAD')
      && String(request.headers.accept ?? '').includes('text/html')
      && !notFoundPath.startsWith('/api/')
      && !notFoundPath.startsWith('/private/')
      && publicHostPattern(config).test(request.headers.host ?? '')) {
      const page = path.join(config.webOutputRoot, '404.html')
      if (existsSync(page)) {
        applyStaticHeaders(reply, page, config.webOutputRoot, '_next/static/')
        reply.code(404).type('text/html; charset=utf-8')
        return request.method === 'HEAD' ? reply.send() : reply.send(readFileSync(page, 'utf8'))
      }
    }
    return reply.code(404).send({ error: 'Not found' })
  })

  app.setErrorHandler(async (error: FastifyError, _request, reply) => {
    if (error instanceof ArticleConflictError) {
      return reply.code(409).send({ error: error.message, currentDigest: error.currentDigest })
    }
    if (error instanceof DraftConflictError) {
      return reply.code(409).send({ error: error.message, currentDigest: error.currentDigest })
    }
    if (error instanceof SiteSettingsConflictError) {
      return reply.code(409).send({ error: error.message, currentDigest: error.currentDigest })
    }
    if (error instanceof McpTokenError || error instanceof McpApprovalError) {
      return reply.code(error.statusCode).send({ error: error.message })
    }
    if (error instanceof AccountError) {
      if (error.retryAfterSeconds !== undefined) reply.header('retry-after', error.retryAfterSeconds)
      return reply.code(error.statusCode).send({ error: error.message })
    }
    if (error instanceof WebAuthnError || error instanceof OidcError) {
      return reply.code(error.statusCode).send({ error: error.message })
    }
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500
    if (statusCode === 500) app.log.error({ err: error }, 'request failed')
    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'Internal server error' : error.message,
    })
  })

  async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    const identity = await auth.authenticate(request)
    if (!identity) {
      return reply.code(401).send({ error: 'Authentication required' })
    }
    request.adminIdentity = identity
    if (config.demoMode) {
      if (demoOwnerAuthorized(request.headers[DEMO_OWNER_HEADER], config.demoOwnerKey)) return
      const params = request.params as Record<string, unknown> | undefined
      const restriction = demoModeRestriction({
        method: request.method,
        route: request.routeOptions.url ?? '',
        params,
      })
      if (restriction) {
        reply.header('cache-control', 'no-store')
        return reply.code(403).send({ error: restriction })
      }
      if (
        request.method === 'PUT'
        && request.routeOptions.url === '/api/v1/admin/drafts/:slug'
        && isDemoDraftSlug(params?.slug)
      ) {
        const filename = demoDraftFilename(params.slug)!
        if (!existsSync(path.join(config.draftsRoot, filename))) {
          let demoDrafts = 0
          if (existsSync(config.draftsRoot)) {
            const entries = await readdir(config.draftsRoot)
            demoDrafts = entries.filter((name) => Boolean(demoDraftFilename(name.replace(/\.md$/, ''))) && name.endsWith('.md')).length
          }
          if (demoDrafts >= DEMO_MAX_DRAFTS) {
            reply.header('cache-control', 'no-store')
            return reply.code(403).send({ error: DEMO_DRAFT_QUOTA_DENIAL })
          }
        }
      }
    }
  }

  async function requireCsrf(request: FastifyRequest, reply: FastifyReply) {
    const identity = request.adminIdentity
    if (!identity || !auth.hasValidCsrf(identity, request)) {
      return reply.code(403).send({ error: 'Invalid CSRF token' })
    }
  }

  function parseDraftSlug(raw: string) {
    const parsed = slugSchema.safeParse(raw)
    if (!parsed.success) throw new DraftError('Invalid draft slug')
    return parsed.data
  }

  function parseIfMatch(value: string | undefined) {
    if (value === undefined) return null
    const digest = /^(?:W\/)?"?([a-f0-9]{64})"?$/.exec(value.trim())?.[1]
    if (!digest) throw new DraftError('If-Match must contain the draft SHA-256 ETag')
    return digest
  }

  function parseArticleSlug(raw: string) {
    const parsed = slugSchema.safeParse(raw)
    if (!parsed.success) throw new ArticleError('Invalid article slug')
    return parsed.data
  }

  function parseArticleIfMatch(value: string | undefined) {
    if (value === undefined) return null
    const digest = /^(?:W\/)?"?([a-f0-9]{64})"?$/.exec(value.trim())?.[1]
    if (!digest) throw new ArticleError('If-Match must contain the article SHA-256 ETag')
    return digest
  }

  const ARTICLE_SAVE_BODY_LIMIT = 2.5 * 1024 * 1024
  // Large Markdown saves travel through FRP and edge proxies that can stall on
  // ~100 KiB request bodies. Accept gzip-encoded JSON for this route and let
  // Fastify count decompressed bytes against the same bodyLimit (zip-bomb safe).
  async function decompressArticleSaveBody(request: FastifyRequest, _reply: FastifyReply, payload: Readable) {
    const rawEncoding = request.headers['content-encoding']
    if (rawEncoding === undefined || rawEncoding === '') return
    const encoding = Array.isArray(rawEncoding) ? rawEncoding.join(',') : rawEncoding
    if (encoding.trim().toLowerCase() !== 'gzip') {
      throw new ArticleError('Unsupported Content-Encoding; only gzip is accepted', 415)
    }
    const contentLength = request.headers['content-length']
    const stream = createGunzip() as ReturnType<typeof createGunzip> & { receivedEncodedLength?: number }
    if (contentLength && /^\d+$/.test(contentLength)) {
      stream.receivedEncodedLength = Number(contentLength)
    }
    payload.once('error', (error) => stream.destroy(error))
    return payload.pipe(stream)
  }

  function parseSettingsIfMatch(value: string | undefined) {
    if (value === undefined) return null
    const digest = /^(?:W\/)?"?([a-f0-9]{64})"?$/.exec(value.trim())?.[1]
    if (!digest) throw new SiteSettingsError('If-Match must contain the settings SHA-256 ETag')
    return digest
  }

  const mediaMetadataPath = path.join(config.storageRoot, 'media-library.json')
  const backupsDir = path.join(config.storageRoot, 'backups')
  const backupOptions = {
    contentRoot: path.dirname(config.publicContentRoot),
    storageRoot: config.storageRoot,
    mediaRoot: config.mediaRoot,
    privateMediaRoot: config.privateMediaRoot,
    backupsDir,
    database,
  }
  const backupScheduler = new BackupScheduler({
    options: backupOptions,
    intervalHours: config.backupSchedule.intervalHours,
    retention: config.backupSchedule.retention,
    startupDelayMs: 60_000,
    canRun: () => !restoreInProgress && !restorePending && !manualBackupInProgress,
    onCreated: (manifest, pruned) => {
      database.recordAudit({
        actor: 'scheduler',
        action: 'backup.create',
        target: pruned.length > 0 ? `${manifest.id} pruned=${pruned.join(',')}` : manifest.id,
      })
      app.log.info({ backup: manifest.id, bytes: manifest.bytes, pruned }, 'scheduled backup created')
    },
    onError: (error) => app.log.error({ err: error }, 'scheduled backup failed'),
  })
  if (config.backupSchedule.enabled) {
    app.addHook('onReady', async () => {
      backupScheduler.start()
    })
  }

  /** Audit metadata only: actor, action, target and timestamp; never request bodies. */
  function recordAudit(request: FastifyRequest, action: string, target: string) {
    database.recordAudit({
      actor: request.adminIdentity?.username ?? 'visitor',
      action,
      target,
    })
  }

  /**
   * Public media covers uploads and the migrated VanBlog files; private media
   * keeps its own store and is only visible through the authenticated console.
   */
  function mediaLibraryContext(request: FastifyRequest): {
    store: MediaStore
    mediaRoot: string
    scanRoots: MediaScanRoot[]
  } {
    const raw = (request.query as { store?: unknown } | undefined)?.store
    if (raw !== undefined && raw !== 'public' && raw !== 'private') {
      throw new MediaError('Invalid media store')
    }
    const store: MediaStore = raw === 'private' ? 'private' : 'public'
    if (store === 'private') {
      return {
        store,
        mediaRoot: config.privateMediaRoot,
        scanRoots: [{ store: 'private', root: config.privateContentRoot }],
      }
    }
    return {
      store,
      mediaRoot: config.mediaRoot,
      scanRoots: [
        { store: 'public', root: config.publicContentRoot },
        {
          store: 'public',
          root: path.dirname(config.siteSettingsPath),
          files: [config.siteSettingsPath],
          onlyFiles: true,
        },
        { store: 'drafts', root: config.draftsRoot },
        { store: 'private', root: config.privateContentRoot },
      ],
    }
  }

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    service: 'northframe',
    version: '0.1.3',
  }))

  app.get('/api/v1/auth/config', async () => auth.authConfig())

  app.get('/api/v1/auth/oidc/start', async (request, reply) => {
    try {
      const result = await auth.oidcStart(request, reply)
      reply.header('cache-control', 'no-store')
      return reply.redirect(result.url)
    } catch (error) {
      if (config.oidc.enabled && (error instanceof OidcError || error instanceof AccountError)) {
        app.log.info({ reason: error.message }, 'oidc start rejected')
        reply.header('cache-control', 'no-store')
        return reply.redirect(`${config.adminOrigin ?? config.publicOrigin}/?auth_error=oidc_failed`)
      }
      throw error
    }
  })

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    '/api/v1/auth/oidc/callback',
    async (request, reply) => {
      if (!config.oidc.enabled) throw new OidcError('Not found', 404)
      const adminOrigin = config.adminOrigin ?? config.publicOrigin
      try {
        const result = await auth.oidcCallback(request.query, request, reply)
        database.recordAudit({ actor: result.user.username, action: 'auth.login.oidc', target: 'sso' })
        reply.header('cache-control', 'no-store')
        return reply.redirect(`${adminOrigin}/`)
      } catch (error) {
        const reason = request.query.error === 'access_denied' ? 'oidc_denied' : 'oidc_failed'
        if (error instanceof OidcError) {
          app.log.info({ reason: error.message }, 'oidc login rejected')
        } else if (!(error instanceof AccountError)) {
          app.log.error({ err: error }, 'oidc login failed')
        }
        reply.header('cache-control', 'no-store')
        return reply.redirect(`${adminOrigin}/?auth_error=${reason}`)
      }
    },
  )

  app.post<{ Body: { username: string; password: string } }>('/api/v1/auth/login', {
    bodyLimit: 2048,
    schema: {
      body: {
        type: 'object',
        required: ['username', 'password'],
        additionalProperties: false,
        properties: {
          username: { type: 'string', minLength: 1, maxLength: 64 },
          password: { type: 'string', minLength: 1, maxLength: 256 },
        },
      },
    },
  }, async (request, reply) => {
    const result = await auth.login(request.body.username, request.body.password, request, reply)
    if (reply.statusCode === 200 && result && typeof result === 'object' && 'user' in result) {
      database.recordAudit({ actor: request.body.username, action: 'auth.login', target: 'console' })
    }
    return result
  })

  app.post<{ Body: { challengeToken: string; method: 'totp' | 'recovery'; code: string } }>(
    '/api/v1/auth/mfa/verify',
    {
      bodyLimit: 4096,
      schema: {
        body: {
          type: 'object',
          required: ['challengeToken', 'method', 'code'],
          additionalProperties: false,
          properties: {
            challengeToken: { type: 'string', minLength: 1, maxLength: 256 },
            method: { type: 'string', enum: ['totp', 'recovery'] },
            code: { type: 'string', minLength: 1, maxLength: 64 },
          },
        },
      },
    },
    async (request, reply) => {
      const result = await auth.verifyMfa(request.body, request, reply)
      database.recordAudit({
        actor: result.user.username,
        action: 'auth.login.mfa',
        target: request.body.method,
      })
      return result
    },
  )

  app.post<{ Body: { challengeToken: string } }>(
    '/api/v1/auth/mfa/passkey/options',
    {
      bodyLimit: 2048,
      schema: {
        body: {
          type: 'object',
          required: ['challengeToken'],
          additionalProperties: false,
          properties: {
            challengeToken: { type: 'string', minLength: 1, maxLength: 256 },
          },
        },
      },
    },
    async (request) => auth.startMfaPasskey(request.body.challengeToken, request),
  )

  app.post<{ Body: { challengeToken: string; challengeId: string; credential: Record<string, unknown> } }>(
    '/api/v1/auth/mfa/passkey/verify',
    {
      bodyLimit: 64 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['challengeToken', 'challengeId', 'credential'],
          additionalProperties: false,
          properties: {
            challengeToken: { type: 'string', minLength: 1, maxLength: 256 },
            challengeId: { type: 'string', minLength: 1, maxLength: 256 },
            credential: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const result = auth.verifyMfaPasskey(
        {
          challengeToken: request.body.challengeToken,
          challengeId: request.body.challengeId,
          credential: request.body.credential as unknown as Parameters<AuthService['verifyMfaPasskey']>[0]['credential'],
        },
        request,
        reply,
      )
      database.recordAudit({ actor: result.user.username, action: 'auth.login.mfa', target: 'passkey' })
      return result
    },
  )

  app.post('/api/v1/auth/passkey/options', {
    bodyLimit: 2048,
  }, async (request) => auth.startPasskeyLogin(request))

  app.post<{ Body: { challengeId: string; credential: Record<string, unknown> } }>(
    '/api/v1/auth/passkey/verify',
    {
      bodyLimit: 64 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['challengeId', 'credential'],
          additionalProperties: false,
          properties: {
            challengeId: { type: 'string', minLength: 1, maxLength: 256 },
            credential: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const result = auth.verifyPasskeyLogin(
        {
          challengeId: request.body.challengeId,
          credential: request.body.credential as unknown as Parameters<AuthService['verifyPasskeyLogin']>[0]['credential'],
        },
        request,
        reply,
      )
      database.recordAudit({ actor: result.user.username, action: 'auth.login.passkey', target: 'console' })
      return result
    },
  )

  app.get('/api/v1/auth/session', async (request, reply) => {
    return auth.session(request, reply)
  })

  app.post('/api/v1/auth/logout', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    recordAudit(request, 'auth.logout', request.adminIdentity!.username)
    return auth.logout(request.adminIdentity!, reply)
  })

  app.get('/api/v1/admin/account', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return auth.account()
  })

  app.put<{ Body: { currentPassword: string; username?: string; newPassword?: string } }>(
    '/api/v1/admin/account',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 8 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['currentPassword'],
          additionalProperties: false,
          properties: {
            currentPassword: { type: 'string', minLength: 1, maxLength: 256 },
            username: { type: 'string', minLength: 1, maxLength: 64 },
            newPassword: { type: 'string', maxLength: 256 },
          },
        },
      },
    },
    async (request, reply) => {
      const identity = request.adminIdentity!
      const rate = authLimiter.consume(`account:${identity.username}:${request.ip}`, 8, 15 * 60 * 1000)
      if (!rate.allowed) {
        return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
          error: 'Account change rate limit exceeded',
        })
      }
      const result = await auth.changeCredentials(request.body, reply)
      recordAudit(request, 'account.update', result.username)
      return result
    },
  )

  function parseAccountId(raw: string, label: string) {
    if (!/^[1-9][0-9]{0,14}$/.test(raw)) throw new AccountError(`无效的${label} ID。`)
    const id = Number(raw)
    if (!Number.isSafeInteger(id) || id < 1) throw new AccountError(`无效的${label} ID。`)
    return id
  }

  app.get('/api/v1/admin/account/passkeys', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return { passkeys: auth.listPasskeys() }
  })

  app.post('/api/v1/admin/account/passkeys/options', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request) => auth.startPasskeyRegistration(request.adminIdentity!))

  app.post<{ Body: { challengeId: string; label?: string; response: Record<string, unknown> } }>(
    '/api/v1/admin/account/passkeys',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 64 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['challengeId', 'response'],
          additionalProperties: false,
          properties: {
            challengeId: { type: 'string', minLength: 1, maxLength: 256 },
            label: { type: 'string', maxLength: 80 },
            response: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const identity = request.adminIdentity!
      const result = auth.finishPasskeyRegistration(identity, {
        challengeId: request.body.challengeId,
        ...(request.body.label !== undefined ? { label: request.body.label } : {}),
        response: request.body.response as unknown as Parameters<AuthService['finishPasskeyRegistration']>[1]['response'],
      })
      recordAudit(request, 'account.passkey.add', `#${result.passkey.id} ${result.passkey.label}`)
      return reply.code(201).send(result)
    },
  )

  app.delete<{ Params: { id: string } }>('/api/v1/admin/account/passkeys/:id', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const id = parseAccountId(request.params.id, '通行密钥')
    auth.deletePasskey(id)
    recordAudit(request, 'account.passkey.remove', `#${id}`)
    return reply.code(204).send()
  })

  app.post('/api/v1/admin/account/mfa/totp/setup', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request) => auth.startTotpSetup(request.adminIdentity!))

  app.post<{ Body: { code: string } }>(
    '/api/v1/admin/account/mfa/totp/enable',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 2048,
      schema: {
        body: {
          type: 'object',
          required: ['code'],
          additionalProperties: false,
          properties: { code: { type: 'string', minLength: 1, maxLength: 16 } },
        },
      },
    },
    async (request) => {
      const identity = request.adminIdentity!
      const result = auth.enableTotp(identity, request.body.code)
      recordAudit(request, 'account.mfa.totp.enable', identity.username)
      return result
    },
  )

  app.post<{ Body: { currentPassword: string } }>(
    '/api/v1/admin/account/mfa/totp/disable',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 4096,
      schema: {
        body: {
          type: 'object',
          required: ['currentPassword'],
          additionalProperties: false,
          properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 256 } },
        },
      },
    },
    async (request, reply) => {
      const identity = request.adminIdentity!
      const rate = authLimiter.consume(`account:${identity.username}:${request.ip}`, 8, 15 * 60 * 1000)
      if (!rate.allowed) {
        return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
          error: 'Account change rate limit exceeded',
        })
      }
      const result = await auth.disableTotp(identity, request.body.currentPassword)
      recordAudit(request, 'account.mfa.totp.disable', identity.username)
      return result
    },
  )

  app.post<{ Body: { currentPassword: string } }>(
    '/api/v1/admin/account/mfa/recovery-codes/regenerate',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 4096,
      schema: {
        body: {
          type: 'object',
          required: ['currentPassword'],
          additionalProperties: false,
          properties: { currentPassword: { type: 'string', minLength: 1, maxLength: 256 } },
        },
      },
    },
    async (request, reply) => {
      const identity = request.adminIdentity!
      const rate = authLimiter.consume(`account:${identity.username}:${request.ip}`, 8, 15 * 60 * 1000)
      if (!rate.allowed) {
        return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
          error: 'Account change rate limit exceeded',
        })
      }
      const result = await auth.regenerateRecoveryCodes(identity, request.body.currentPassword)
      recordAudit(request, 'account.mfa.recovery.regenerate', identity.username)
      return result
    },
  )

  app.get('/api/v1/admin/account/sessions', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    return auth.listSessions(request.adminIdentity!)
  })

  app.put<{ Body: { idleTimeoutMinutes: number | null } }>(
    '/api/v1/admin/account/session-policy',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 2048,
      schema: {
        body: {
          type: 'object',
          required: ['idleTimeoutMinutes'],
          additionalProperties: false,
          properties: {
            idleTimeoutMinutes: { type: ['integer', 'null'], minimum: 5, maximum: 10_080 },
          },
        },
      },
    },
    async (request) => {
      const identity = request.adminIdentity!
      const result = auth.updateSessionPolicy({ idleTimeoutMinutes: request.body.idleTimeoutMinutes })
      recordAudit(
        request,
        'account.session_policy',
        result.idleTimeoutSource === 'account'
          ? `idle=${result.idleTimeoutMinutes}m`
          : 'idle=default',
      )
      return result
    },
  )

  app.delete<{ Params: { id: string } }>('/api/v1/admin/account/sessions/:id', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const id = parseAccountId(request.params.id, '会话')
    const result = auth.revokeSession(identity, id, reply)
    recordAudit(request, 'account.session.revoke', `#${id}${result.current ? ' (current)' : ''}`)
    return result
  })

  app.post('/api/v1/admin/account/sessions/revoke-others', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request) => {
    const result = auth.revokeOtherSessions(request.adminIdentity!)
    recordAudit(request, 'account.session.revoke_others', `${result.revoked} sessions`)
    return result
  })

  function parseMcpTokenId(raw: string) {
    if (!/^[1-9][0-9]{0,14}$/.test(raw)) throw new McpTokenError('无效的 MCP 凭证 ID。')
    const id = Number(raw)
    if (!Number.isSafeInteger(id) || id < 1) throw new McpTokenError('无效的 MCP 凭证 ID。')
    return id
  }

  app.get('/api/v1/admin/mcp/tokens', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return {
      enabled: config.mcpEnabled,
      tokenPepperConfigured: mcpTokens.tokenPepperConfigured,
      tokens: mcpTokens.list(),
    }
  })

  app.post<{ Body: { label: string; scopes: string[]; expiresInDays?: number } }>(
    '/api/v1/admin/mcp/tokens',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 8 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['label', 'scopes'],
          additionalProperties: false,
          properties: {
            label: { type: 'string', minLength: 1, maxLength: 80 },
            scopes: {
              type: 'array',
              minItems: 1,
              maxItems: 6,
              items: { type: 'string', minLength: 1, maxLength: 80 },
            },
            expiresInDays: { type: 'integer', minimum: 1, maximum: 90 },
          },
        },
      },
    },
    async (request, reply) => {
      const identity = request.adminIdentity!
      const rate = articleLimiter.consume(`mcp-token:${identity.username}:${request.ip}`, 20, 10 * 60 * 1000)
      if (!rate.allowed) {
        return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
          error: 'MCP token management rate limit exceeded',
        })
      }
      const result = mcpTokens.create(request.body, identity.username)
      recordAudit(request, 'mcp.token.create', `#${result.token.id} ${result.token.label}`)
      reply.header('cache-control', 'no-store')
      return reply.code(201).send(result)
    },
  )

  app.delete<{ Params: { id: string } }>('/api/v1/admin/mcp/tokens/:id', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`mcp-token:${identity.username}:${request.ip}`, 20, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'MCP token management rate limit exceeded',
      })
    }
    const id = parseMcpTokenId(request.params.id)
    if (!mcpTokens.revoke(id)) throw new McpTokenError('MCP 凭证不存在或已撤销。', 404)
    const cancelledApprovals = mcpApprovals.cancelPendingForToken(id)
    recordAudit(request, 'mcp.token.revoke', `#${id} cancelledApprovals=${cancelledApprovals}`)
    return reply.code(204).send()
  })

  function parseMcpApprovalId(raw: string) {
    if (!/^[1-9][0-9]{0,14}$/.test(raw)) throw new McpApprovalError('无效的 MCP 审批 ID。')
    const id = Number(raw)
    if (!Number.isSafeInteger(id) || id < 1) throw new McpApprovalError('无效的 MCP 审批 ID。')
    return id
  }

  app.get('/api/v1/admin/mcp/approvals', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return { approvals: mcpApprovals.list() }
  })

  app.post<{ Params: { id: string } }>('/api/v1/admin/mcp/approvals/:id/approve', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`mcp-approval:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'MCP approval rate limit exceeded',
      })
    }
    const id = parseMcpApprovalId(request.params.id)
    if (!config.mcpEnabled) throw new McpApprovalError('MCP 当前已关闭，无法执行审批请求。', 409)
    const approval = mcpApprovals.claim(id, identity.username)
    recordAudit(request, 'mcp.approval.approve', `${approval.action}:#${id}`)
    try {
      if (approval.action === 'publish:run') {
        const approver = identity.username
        const started = await publish.build({
          onSettled: (settled) => {
            mcpApprovals.finish(id, settled.ok ? 'executed' : 'failed')
            database.recordAudit({
              actor: approver,
              action: 'mcp.approval.execute',
              target: settled.ok
                ? `${approval.action}:#${id} release=${settled.id}`
                : `${approval.action}:#${id} failed`,
            })
          },
        })
        // The build runs asynchronously; the approval stays "approved" until
        // the completion callback records executed/failed after the real build.
        reply.header('cache-control', 'no-store')
        return { approval: mcpApprovals.get(id), result: started }
      }
      const releaseId = approval.target === 'previous' ? undefined : approval.target
      const result = await publish.rollback(releaseId)
      const updated = mcpApprovals.finish(id, 'executed')
      recordAudit(request, 'mcp.approval.execute', `${approval.action}:#${id} target=${approval.target}`)
      reply.header('cache-control', 'no-store')
      return { approval: updated, result }
    } catch (error) {
      mcpApprovals.finish(id, 'failed')
      recordAudit(request, 'mcp.approval.execute', `${approval.action}:#${id} failed`)
      if (error instanceof PublishError) throw error
      throw new McpApprovalError(error instanceof Error ? error.message : 'MCP 审批执行失败。', 500)
    }
  })

  app.post<{ Params: { id: string } }>('/api/v1/admin/mcp/approvals/:id/reject', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request) => {
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`mcp-approval:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      const error = new McpApprovalError('MCP approval rate limit exceeded', 429)
      throw error
    }
    const id = parseMcpApprovalId(request.params.id)
    const approval = mcpApprovals.reject(id, identity.username)
    recordAudit(request, 'mcp.approval.reject', `${approval.action}:#${id}`)
    return { approval }
  })

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/mcp',
    bodyLimit: 3 * MAX_DRAFT_BYTES,
    handler: async (request, reply) => handleMcpRequest(request, reply, mcpRuntime),
  })

  async function refreshPublicPageSlugs() {
    if (!publicPageRefresh) {
      publicPageRefresh = loadPublicPosts(config.publicContentRoot).then((live) => {
        publicPageSlugs = new Set(live.map((post) => post.metadata.slug))
        publicPageCacheExpiresAt = clock() + 30_000
      }).finally(() => {
        publicPageRefresh = null
      })
    }
    await publicPageRefresh
  }

  function invalidatePublicPageCache() {
    publicPageCacheExpiresAt = 0
  }

  async function publicPageExists(page: string) {
    if (clock() >= publicPageCacheExpiresAt) {
      await refreshPublicPageSlugs()
    }
    if (publicPageSlugs.has(page)) return true
    // A newly promoted/created post is visible immediately without forcing a
    // full Markdown scan for every attacker-chosen unknown page.
    if (existsSync(path.join(config.publicContentRoot, 'posts', `${page}.md`))) {
      await refreshPublicPageSlugs()
      if (publicPageSlugs.has(page)) return true
    }
    return false
  }

  async function assertCommentPageExists(page: string) {
    if (page === COMMENT_GUESTBOOK_PAGE) return
    if (await publicPageExists(page)) return
    throw new CommentError('页面不存在。', 404)
  }

  function commentIpHash(request: FastifyRequest) {
    return createHmac('sha256', commentHashSalt as string).update(request.ip).digest('hex')
  }

  app.get<{ Querystring: { page?: string } }>('/api/v1/comments', async (request, reply) => {
    const page = validateCommentPage(request.query.page)
    const ipHash = commentIpHash(request)
    const readRate = commentLimiter.consume(`comment:read:${ipHash}`, 120, 10 * 60 * 1000)
    if (!readRate.allowed) {
      return reply.code(429).header('retry-after', readRate.retryAfterSeconds).send({
        error: '评论读取过于频繁，请稍后再试。',
      })
    }
    await assertCommentPageExists(page)
    reply.header('cache-control', 'no-store')
    return {
      comments: database.listApprovedComments(page).map(publicComment),
    }
  })

  app.post<{
    Body: {
      page: string
      author: string
      body: string
      website?: string
      parentId?: number
      honeypot?: string
      startedAt: number
    }
  }>('/api/v1/comments', {
    bodyLimit: 16 * 1024,
    schema: {
      body: {
        type: 'object',
        required: ['page', 'author', 'body', 'startedAt'],
        additionalProperties: false,
        properties: {
          page: { type: 'string', minLength: 1, maxLength: 80 },
          author: { type: 'string', minLength: 0, maxLength: 200 },
          body: { type: 'string', minLength: 0, maxLength: 4_000 },
          website: { type: 'string', maxLength: 300 },
          parentId: { type: 'integer', minimum: 1 },
          honeypot: { type: 'string', maxLength: 200 },
          startedAt: { type: 'number' },
        },
      },
    },
  }, async (request, reply) => {
    if (config.demoMode) {
      reply.header('cache-control', 'no-store')
      return reply.code(403).send({ error: DEMO_COMMENT_SUBMIT_DENIAL })
    }
    const payload = request.body
    if (typeof payload.honeypot === 'string' && payload.honeypot.trim().length > 0) {
      return reply.code(202).send({ accepted: true })
    }
    const page = validateCommentPage(payload.page)
    await assertCommentPageExists(page)
    assertSubmitTiming(payload.startedAt, clock())
    const comment = normalizeCommentInput(payload)
    if (comment.parentId !== null) {
      const parent = database.getComment(comment.parentId)
      if (!parent || parent.page !== page || parent.status !== 'approved') {
        throw new CommentError('回复的评论不存在或尚未通过审核。')
      }
    }

    const ipHash = commentIpHash(request)
    const perPage = commentLimiter.consume(`comment:page:${ipHash}:${page}`, 5, 10 * 60 * 1000)
    const perIp = commentLimiter.consume(`comment:ip:${ipHash}`, 20, 10 * 60 * 1000)
    if (!perPage.allowed || !perIp.allowed) {
      return reply.code(429).header('retry-after', Math.max(perPage.retryAfterSeconds, perIp.retryAfterSeconds)).send({
        error: '评论提交过于频繁，请稍后再试。',
      })
    }
    const terms = database.listCommentBlocklist()
    const status = matchesBlocklist(terms, comment.author, comment.body, comment.website) ? 'rejected' : 'pending'
    const counts = database.commentCounts()
    if (
      counts.total >= COMMENT_MAX_TOTAL
      || (status === 'pending' && counts.pending >= COMMENT_MAX_PENDING)
    ) {
      return reply.code(429).header('retry-after', '300').send({
        error: '评论队列已满，请稍后再试。',
      })
    }
    const id = database.createComment({
      page,
      parentId: comment.parentId,
      author: comment.author,
      website: comment.website,
      body: comment.body,
      status,
      createdAt: new Date(clock()).toISOString(),
    })
    recordAudit(request, 'comment.submit', `${page}#${id}${status === 'rejected' ? ' (blocklist)' : ''}`)
    reply.header('cache-control', 'no-store')
    return reply.code(201).send({ accepted: true, id, status })
  })

  app.get<{ Querystring: { status?: string; page?: string; limit?: string; offset?: string } }>(
    '/api/v1/admin/comments',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const rawStatus = request.query.status ?? 'pending'
      const status = rawStatus === 'all' ? undefined : validateCommentStatus(rawStatus)
      const page = request.query.page ? validateCommentPage(request.query.page) : undefined
      const limit = Math.min(200, Math.max(1, Number.parseInt(request.query.limit ?? '100', 10) || 100))
      const offset = Math.max(0, Number.parseInt(request.query.offset ?? '0', 10) || 0)
      const rows = database.listComments({ status, page, limit, offset })
      reply.header('cache-control', 'no-store')
      return {
        comments: rows.map((row) => adminComment(row as Parameters<typeof adminComment>[0])),
        counts: database.commentCounts(),
        total: database.countComments({ status, page }),
      }
    },
  )

  app.get('/api/v1/admin/comments/blocklist', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return { terms: database.listCommentBlocklist() }
  })

  app.put<{ Body: { terms: string[] } }>('/api/v1/admin/comments/blocklist', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 16 * 1024,
    schema: {
      body: {
        type: 'object',
        required: ['terms'],
        additionalProperties: false,
        properties: {
          terms: {
            type: 'array',
            maxItems: 100,
            items: { type: 'string', minLength: 1, maxLength: 100 },
          },
        },
      },
    },
  }, async (request) => {
    const seen = new Set<string>()
    const terms: string[] = []
    for (const raw of request.body.terms) {
      const term = raw.replace(/[\u0000-\u001f]/g, '').trim()
      if (!term) continue
      if (term.length > 80) throw new CommentError('屏蔽词不能超过 80 个字符。')
      const key = term.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      terms.push(term)
    }
    database.replaceCommentBlocklist(terms, new Date().toISOString())
    recordAudit(request, 'comments.blocklist', `${terms.length} terms`)
    return { terms: database.listCommentBlocklist() }
  })

  app.post<{ Body: { ids: number[]; action: 'approve' | 'reject' | 'delete' } }>(
    '/api/v1/admin/comments/bulk',
    {
      preHandler: [requireAdmin, requireCsrf],
      bodyLimit: 16 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['ids', 'action'],
          additionalProperties: false,
          properties: {
            ids: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'integer', minimum: 1 } },
            action: { type: 'string', enum: ['approve', 'reject', 'delete'] },
          },
        },
      },
    },
    async (request) => {
      const { ids, action } = request.body
      const result = action === 'delete'
        ? { updated: database.deleteComments(ids) }
        : {
            updated: database.updateCommentStatus(
              ids,
              action === 'approve' ? 'approved' : 'rejected',
              new Date().toISOString(),
            ),
          }
      recordAudit(request, `comments.bulk.${action}`, ids.slice(0, 20).join(','))
      return result
    },
  )

  app.patch<{ Params: { id: string }; Body: { status: string } }>('/api/v1/admin/comments/:id', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 4096,
    schema: {
      body: {
        type: 'object',
        required: ['status'],
        additionalProperties: false,
        properties: { status: { type: 'string', enum: ['pending', 'approved', 'rejected'] } },
      },
    },
  }, async (request) => {
    const id = parseCommentId(request.params.id)
    const existing = database.getComment(id)
    if (!existing) throw new CommentError('评论不存在。', 404)
    const status = validateCommentStatus(request.body.status)
    database.updateCommentStatus([id], status, new Date().toISOString())
    recordAudit(request, `comments.status.${status}`, `#${id}`)
    const updated = database.getComment(id)
    return { comment: adminComment(updated as Parameters<typeof adminComment>[0]) }
  })

  app.get<{ Querystring: { action?: string; limit?: string; offset?: string } }>(
    '/api/v1/admin/audit',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const action = typeof request.query.action === 'string' && request.query.action.trim()
        ? request.query.action.trim()
        : undefined
      const limit = Math.min(500, Math.max(1, Number.parseInt(request.query.limit ?? '100', 10) || 100))
      const offset = Math.max(0, Number.parseInt(request.query.offset ?? '0', 10) || 0)
      reply.header('cache-control', 'no-store')
      return {
        entries: database.listAudit({ action, limit, offset }),
        total: database.countAudit({ action }),
      }
    },
  )

  function validateBackupId(raw: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(raw)) throw new BackupError('无效的备份 ID。')
    return raw
  }

  app.get('/api/v1/admin/backups', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    const backups = await listBackups(backupsDir)
    const latestAt = backups[0]?.createdAt ?? null
    const fallbackNext = latestAt
      ? new Date(Date.parse(latestAt) + config.backupSchedule.intervalHours * 3_600_000).toISOString()
      : null
    return {
      backups,
      schedule: {
        enabled: config.backupSchedule.enabled,
        intervalHours: config.backupSchedule.intervalHours,
        retention: config.backupSchedule.retention,
        lastBackupAt: latestAt,
        nextRunAt: config.backupSchedule.enabled
          ? (backupScheduler.getNextRunAt() ?? fallbackNext)
          : null,
      },
    }
  })

  app.post('/api/v1/admin/backups', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`backup:${identity.username}:${request.ip}`, 4, 60 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: '备份创建过于频繁，请稍后再试。',
      })
    }
    manualBackupInProgress = true
    try {
      const manifest = await createBackup(backupOptions)
      recordAudit(request, 'backup.create', manifest.id)
      return reply.code(201).send(manifest)
    } finally {
      manualBackupInProgress = false
    }
  })

  app.get<{ Params: { id: string } }>('/api/v1/admin/backups/:id/download', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const id = validateBackupId(request.params.id)
    const archive = path.join(backupsDir, `${id}.tar.gz`)
    const info = await stat(archive).catch(() => null)
    if (!info || !info.isFile()) throw new BackupError('备份不存在。', 404)
    reply.header('cache-control', 'no-store')
    reply.header('content-disposition', `attachment; filename="${id}.tar.gz"`)
    reply.type('application/gzip')
    return reply.send(createReadStream(archive))
  })

  app.post<{ Params: { id: string } }>('/api/v1/admin/backups/:id/verify', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request) => {
    const id = validateBackupId(request.params.id)
    const result = await verifyBackup(backupsDir, id)
    recordAudit(request, 'backup.verify', `${id} ${result.ok ? 'ok' : 'failed'}`)
    return { id, ...result }
  })

  app.post<{ Params: { id: string }; Body?: { confirm?: string } }>('/api/v1/admin/backups/:id/restore', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request) => {
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`restore:${identity.username}:${request.ip}`, 2, 30 * 60 * 1000)
    if (!rate.allowed) throw new BackupError('恢复操作过于频繁，请稍后再试。', 429)
    if (request.body?.confirm !== 'RESTORE') {
      throw new BackupError('请输入 RESTORE 确认恢复。')
    }
    const id = validateBackupId(request.params.id)
    const publishState = publish.getStatus().state
    if (publishState === 'building' || publishState === 'scanning' || publishState === 'promoting') {
      throw new BackupError('发布构建或回滚进行中，暂不能恢复备份。', 409)
    }
    restoreInProgress = true
    try {
      const result = await restoreBackup(backupOptions, id)
      if (result.restartRequired) restorePending = true
      invalidatePublicPageCache()
      recordAudit(request, 'backup.restore', `${id} safety=${result.safetyBackup.id}`)
      return {
        ...result,
        republishRequired: Boolean(result.contentRestored || result.mediaRestored || result.privateMediaRestored),
      }
    } finally {
      restoreInProgress = false
    }
  })

  app.delete<{ Params: { id: string } }>('/api/v1/admin/backups/:id', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const id = validateBackupId(request.params.id)
    await deleteBackup(backupsDir, id)
    recordAudit(request, 'backup.delete', id)
    return reply.code(204).send()
  })

  app.get('/api/v1/admin/overview', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    const [livePosts, drafts, publicMedia, privateMedia, settings] = await Promise.all([
      loadPublicPosts(config.publicContentRoot),
      listDrafts(config.draftsRoot),
      listMediaStore(config.mediaRoot, 'public'),
      listMediaStore(config.privateMediaRoot, 'private'),
      readSiteSettings(config.siteSettingsPath).catch(() => null),
    ])
    const views = database.listViews(1_000)
    const viewMap = new Map(views.map((row) => [row.slug, row]))
    const listed = livePosts.filter((post) => post.metadata.visibility === 'public')
    const categories = new Set(livePosts.map((post) => post.metadata.category))
    const tags = new Set(livePosts.flatMap((post) => post.metadata.tags))
    const recentPosts = [...livePosts]
      .sort((left, right) => (
        (right.metadata.updatedAt ?? right.metadata.publishedAt)
          .localeCompare(left.metadata.updatedAt ?? left.metadata.publishedAt)
      ))
      .slice(0, 5)
      .map((post) => ({
        slug: post.metadata.slug,
        title: post.metadata.title,
        category: post.metadata.category,
        updatedAt: post.metadata.updatedAt ?? post.metadata.publishedAt,
        views: viewMap.get(post.metadata.slug)?.views ?? 0,
      }))
    const publishStatus = publish.getStatus()
    const mediaBytes = await Promise.all([
      mediaRootBytes(config.mediaRoot),
      mediaRootBytes(config.privateMediaRoot),
    ])
    const account = auth.account()
    reply.header('cache-control', 'no-store')
    return {
      capabilities: {
        editorWrite: true,
        mediaUpload: true,
        publish: true,
        mcp: config.mcpEnabled,
      },
      site: {
        name: settings?.settings.identity.name ?? null,
        settingsExists: settings?.exists ?? false,
        publicOrigin: config.publicOrigin,
      },
      counts: {
        publicArticles: listed.length,
        unlistedArticles: livePosts.length - listed.length,
        drafts: drafts.length,
        categories: categories.size,
        tags: tags.size,
      },
      media: {
        publicItems: publicMedia.length,
        privateItems: privateMedia.length,
        items: publicMedia.length + privateMedia.length,
        bytes: mediaBytes[0] + mediaBytes[1],
      },
      views: {
        total: views.reduce((total, row) => total + row.views, 0),
        trackedArticles: views.length,
      },
      comments: database.commentCounts(),
      release: {
        state: publishStatus.state,
        current: publishStatus.current,
        previous: publishStatus.previous,
        startedAt: publishStatus.startedAt,
        lastError: publishStatus.lastError,
      },
      recentPosts,
      account: {
        username: account.username,
        source: account.source,
        mcp: account.mcp,
      },
    }
  })

  // Read-only article inventory for the console. Reads the public content root on
  // every request so a finished publish build is visible without a restart.
  app.get('/api/v1/admin/posts', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    const published = await loadPublicPosts(config.publicContentRoot)
    reply.header('cache-control', 'no-store')
    return {
      posts: published
        .map((post) => ({
          slug: post.metadata.slug,
          title: post.metadata.title,
          summary: post.metadata.summary,
          category: post.metadata.category,
          tags: post.metadata.tags,
          publishedAt: post.metadata.publishedAt,
          updatedAt: post.metadata.updatedAt ?? null,
          top: post.metadata.top,
          template: post.metadata.template,
          visibility: post.metadata.visibility,
          cover: post.metadata.cover ?? null,
          views: database.getViews(post.metadata.slug),
        }))
        .sort((a, b) => (b.updatedAt ?? b.publishedAt).localeCompare(a.updatedAt ?? a.publishedAt)),
    }
  })

  app.get<{ Params: { slug: string } }>('/api/v1/admin/posts/:slug', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const article = await readArticle(config.publicContentRoot, slug)
    if (!article) return reply.code(404).send({ error: 'Article not found' })
    reply.header('etag', `"${article.digest}"`)
    return reply.send({ content: article.content, digest: article.digest })
  })

  app.put<{ Params: { slug: string }; Body: { content: string } }>('/api/v1/admin/posts/:slug', {
    preParsing: decompressArticleSaveBody,
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: ARTICLE_SAVE_BODY_LIMIT,
    schema: {
      body: {
        type: 'object',
        required: ['content'],
        additionalProperties: false,
        properties: {
          content: { type: 'string', maxLength: MAX_DRAFT_BYTES },
        },
      },
    },
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`articles:${identity.username}:${request.ip}`, 60, 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Article write rate limit exceeded',
      })
    }
    const expected = parseArticleIfMatch(request.headers['if-match'])
    if (expected === null) throw new ArticleError('If-Match is required to update an article')
    const saved = await writeArticle(config.publicContentRoot, slug, request.body.content, expected)
    invalidatePublicPageCache()
    recordAudit(request, 'article.save', slug)
    reply.header('etag', `"${saved.digest}"`)
    return reply.send({ digest: saved.digest })
  })

  app.get<{ Params: { slug: string } }>('/api/v1/admin/posts/:slug/revisions', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const revisions = await listArticleRevisions(config.publicContentRoot, slug)
    return reply.send({ revisions })
  })

  app.get<{ Params: { slug: string; name: string } }>('/api/v1/admin/posts/:slug/revisions/:name', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const revision = await readArticleRevision(config.publicContentRoot, slug, request.params.name)
    if (!revision) return reply.code(404).send({ error: 'Article revision not found' })
    return reply.send({ content: revision.content, digest: revision.digest })
  })

  app.post<{ Params: { slug: string; name: string } }>('/api/v1/admin/posts/:slug/revisions/:name/restore', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`articles:${identity.username}:${request.ip}`, 60, 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Article write rate limit exceeded',
      })
    }
    const expected = parseArticleIfMatch(request.headers['if-match'])
    if (expected === null) throw new ArticleError('If-Match is required to restore an article revision')
    const restored = await restoreArticleRevision(
      config.publicContentRoot,
      slug,
      request.params.name,
      expected,
    )
    invalidatePublicPageCache()
    recordAudit(request, 'article.revision.restore', `${slug}/${request.params.name}`)
    reply.header('etag', `"${restored.digest}"`)
    return reply.send({ digest: restored.digest })
  })

  app.post<{ Params: { slug: string } }>('/api/v1/admin/posts/:slug/unpublish', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`articles:${identity.username}:${request.ip}`, 60, 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Article write rate limit exceeded',
      })
    }
    const unpublished = await unpublishArticle(config.publicContentRoot, config.draftsRoot, slug)
    invalidatePublicPageCache()
    recordAudit(request, 'article.unpublish', slug)
    return reply.send({ slug, digest: unpublished.digest })
  })

  app.delete<{ Params: { slug: string } }>('/api/v1/admin/posts/:slug', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const slug = parseArticleSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`articles:${identity.username}:${request.ip}`, 60, 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Article write rate limit exceeded',
      })
    }
    const expected = parseArticleIfMatch(request.headers['if-match'])
    if (expected === null) throw new ArticleError('If-Match is required to delete an article')
    await trashArticle(config.publicContentRoot, slug, expected)
    invalidatePublicPageCache()
    recordAudit(request, 'article.delete', slug)
    return reply.code(204).send()
  })

  app.get('/api/v1/admin/site-settings', {
    preHandler: requireAdmin,
  }, async (_request, reply) => {
    reply.header('cache-control', 'no-store')
    return readSiteSettings(config.siteSettingsPath)
  })

  app.put<{ Body: { settings?: unknown } }>('/api/v1/admin/site-settings', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 80 * 1024,
  }, async (request) => {
    const identity = request.adminIdentity!
    const rate = articleLimiter.consume(`settings:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) throw new SiteSettingsError('Site settings write rate limit exceeded', 429)
    const expected = parseSettingsIfMatch(request.headers['if-match'])
    const result = await writeSiteSettings(config.siteSettingsPath, request.body?.settings, expected)
    recordAudit(request, 'site-settings.save', 'content/site.yaml')
    return result
  })

  app.post('/api/v1/admin/media', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.code(415).send({ error: 'Expected multipart/form-data' })
    }

    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`media:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Upload rate limit exceeded',
      })
    }

    const upload = await request.file()
    if (!upload) {
      return reply.code(400).send({ error: 'No image file was provided' })
    }
    if (upload.fieldname !== 'file') {
      upload.file.resume()
      return reply.code(400).send({ error: 'Use the "file" field' })
    }

    let input: Buffer
    try {
      input = await upload.toBuffer()
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 413) return reply.code(413).send({ error: 'Image exceeds the 12 MiB limit' })
      throw error
    }

    const processed = await processImage(input)
    const stored = await storeProcessedImage(config.mediaRoot, processed.data)
    await storeGalleryMediaVariants(config.mediaRoot, stored.relativePath, processed.data)
    recordAudit(request, 'media.upload', stored.url)
    reply.header('cache-control', 'no-store')
    return reply.send({
      url: stored.url,
      width: processed.width,
      height: processed.height,
      bytes: processed.bytes,
      originalBytes: processed.originalBytes,
      sourceFormat: processed.sourceFormat,
    })
  })

  app.get('/api/v1/admin/media', {
    preHandler: requireAdmin,
  }, async () => ({
    media: await listMedia(config.mediaRoot),
  }))

  // Read-only library for pickers and the media page: includes migrated media
  // that is not stored in the content-addressed layout (for example
  // `media/vanblog/*.webp`). `store=private` lists the article-scoped store.
  app.get<{ Querystring: { store?: string } }>('/api/v1/admin/media/library', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const { store, mediaRoot } = mediaLibraryContext(request)
    const [items, metadata, totalBytes] = await Promise.all([
      listMediaStore(mediaRoot, store),
      readMediaMetadata(mediaMetadataPath),
      mediaRootBytes(mediaRoot),
    ])
    reply.header('cache-control', 'no-store')
    return {
      store,
      totalBytes,
      items: items.map((item) => ({
        ...item,
        alt: metadata[item.url]?.alt ?? '',
        caption: metadata[item.url]?.caption ?? '',
      })),
    }
  })

  app.get<{ Querystring: { store?: string; url?: string } }>('/api/v1/admin/media/library/info', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const context = mediaLibraryContext(request)
    const url = request.query.url
    if (typeof url !== 'string' || !url) throw new MediaError('Media URL is required')
    reply.header('cache-control', 'no-store')
    return {
      item: await describeLibraryItem({
        ...context,
        url,
        metadataPath: mediaMetadataPath,
      }),
    }
  })

  app.put<{ Querystring: { store?: string }; Body: { url?: unknown; alt?: unknown; caption?: unknown } }>(
    '/api/v1/admin/media/library/metadata',
    { preHandler: [requireAdmin, requireCsrf], bodyLimit: 8 * 1024 },
    async (request) => {
      const context = mediaLibraryContext(request)
      const body = request.body ?? {}
      if (typeof body.url !== 'string' || !body.url) throw new MediaError('Media URL is required')
      // The sidecar may only describe a file that exists inside this store.
      const resolved = await resolveLibraryFile(context.mediaRoot, context.store, body.url)
      const identity = request.adminIdentity!
      const rate = mediaLimiter.consume(`media:${identity.username}:${request.ip}`, 120, 10 * 60 * 1000)
      if (!rate.allowed) {
        throw new MediaError('Media rate limit exceeded', 429)
      }
      const metadata = await saveMediaMetadata(mediaMetadataPath, resolved.url, body.alt, body.caption)
      recordAudit(request, 'media.metadata', resolved.url)
      return { url: resolved.url, ...metadata }
    },
  )

  app.get<{ Querystring: { store?: string } }>('/api/v1/admin/media/library/usage', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const context = mediaLibraryContext(request)
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`media-scan:${identity.username}:${request.ip}`, 60, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Media scan rate limit exceeded',
      })
    }
    const entries = await listMediaStore(context.mediaRoot, context.store)
    reply.header('cache-control', 'no-store')
    return scanLibraryUsage(entries, context.scanRoots)
  })

  app.post<{ Querystring: { store?: string }; Body: { urls?: unknown } }>(
    '/api/v1/admin/media/library/delete',
    { preHandler: [requireAdmin, requireCsrf], bodyLimit: 64 * 1024 },
    async (request) => {
      const context = mediaLibraryContext(request)
      const body = request.body ?? {}
      if (!Array.isArray(body.urls) || body.urls.length === 0 || body.urls.length > 200) {
        throw new MediaError('Provide between 1 and 200 media URLs')
      }
      if (!body.urls.every((url): url is string => typeof url === 'string' && url.length > 0)) {
        throw new MediaError('Invalid media URL list')
      }
      const identity = request.adminIdentity!
      const rate = mediaLimiter.consume(`media-delete:${identity.username}:${request.ip}`, 20, 10 * 60 * 1000)
      if (!rate.allowed) throw new MediaError('Media delete rate limit exceeded', 429)
      const result = await deleteLibraryItems({
        ...context,
        urls: body.urls,
        metadataPath: mediaMetadataPath,
      })
      recordAudit(request, 'media.library.delete', `${result.deleted.length} deleted, ${result.skipped.length} skipped`)
      return result
    },
  )


  app.delete<{ Params: { digest: string } }>('/api/v1/admin/media/:digest', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const digest = request.params.digest
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new MediaError('Invalid media digest')
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`media:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Media rate limit exceeded',
      })
    }
    // Never delete a file that published articles or drafts still reference.
    const references = await findMediaReferences(digest, [
      { store: 'public', root: config.publicContentRoot },
      {
        store: 'public',
        root: path.dirname(config.siteSettingsPath),
        files: [config.siteSettingsPath],
        onlyFiles: true,
      },
      { store: 'drafts', root: config.draftsRoot },
      { store: 'private', root: config.privateContentRoot },
    ], '/media/')
    if (references.length > 0) {
      return reply.code(409).send({ error: 'Media is referenced by existing content', references })
    }
    await deleteMedia(config.mediaRoot, digest)
    recordAudit(request, 'media.delete', digest)
    return reply.code(204).send()
  })

  app.post<{ Params: { slug: string } }>('/api/v1/admin/drafts/:slug/promote', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const slug = parseDraftSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = draftLimiter.consume(`drafts:${identity.username}:${request.ip}`, 120, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Draft write rate limit exceeded',
      })
    }
    const draft = await readDraft(config.draftsRoot, slug)
    if (!draft) return reply.code(404).send({ error: 'Draft not found' })
    try {
      // The strict public schema (including slug/filename parity and required
      // dates) is enforced here, at the content boundary, not while writing.
      await readPublicPost(path.join(config.draftsRoot, `${slug}.md`))
    } catch (error) {
      throw new DraftError(`Draft is not publishable: ${error instanceof Error ? error.message : 'invalid metadata'}`)
    }
    const expected = request.headers['if-match'] === undefined
      ? null
      : parseArticleIfMatch(request.headers['if-match'])
    const promoted = await promoteDraftToPublic(config.publicContentRoot, slug, draft.content, expected)
    invalidatePublicPageCache()
    recordAudit(request, 'draft.promote', slug)
    return reply.send({ slug, digest: promoted.digest, promoted: true })
  })

  app.get<{ Params: { slug: string } }>('/private/:slug/', {
    constraints: { host: publicHostPattern(config) },
  }, async (request, reply) => {
    const parsed = slugSchema.safeParse(request.params.slug)
    if (!parsed.success) return reply.code(404).send({ error: 'Not found' })
    const post = await loadPrivateArticle(config.privateContentRoot, parsed.data)
    if (!post) return reply.code(404).send({ error: 'Not found' })
    const now = new Date(options.now?.() ?? Date.now())
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow, noarchive')
    if (!hasValidGrant(database, request.cookies, parsed.data, post.metadata.passwordHash, now)) {
      return reply.code(401).type('text/html; charset=utf-8').send(unlockPage(parsed.data))
    }
    return reply.type('text/html; charset=utf-8').send(renderPrivateArticle(post, parsed.data))
  })

  // Article-scoped private media: the grant must be for this article AND the
    // article source must reference the requested file.
  app.get<{ Params: { slug: string; ab: string; cd: string; file: string } }>(
    '/private/:slug/media/:ab/:cd/:file',
    { constraints: { host: publicHostPattern(config) } },
    async (request, reply) => {
      const parsed = slugSchema.safeParse(request.params.slug)
      if (!parsed.success) return reply.code(404).send({ error: 'Not found' })
      const relative = `${request.params.ab}/${request.params.cd}/${request.params.file}`
      const digest = mediaDigestFromRelativePath(relative)
      if (
        !digest
        || relative !== `${digest.slice(0, 2)}/${digest.slice(2, 4)}/${digest}.webp`
      ) {
        return reply.code(404).send({ error: 'Not found' })
      }
      const post = await loadPrivateArticle(config.privateContentRoot, parsed.data)
      if (!post) return reply.code(404).send({ error: 'Not found' })
      const now = new Date(options.now?.() ?? Date.now())
      if (!hasValidGrant(database, request.cookies, parsed.data, post.metadata.passwordHash, now)) {
        return reply.code(401).send({ error: 'Authorization required' })
      }
      if (!articleReferencesPrivateMedia(post.content, relative)) {
        return reply.code(404).send({ error: 'Not found' })
      }
      const filePath = await resolveMediaFile(config.privateMediaRoot, relative)
      if (!filePath) return reply.code(404).send({ error: 'Not found' })
      reply.header('cache-control', 'no-store')
      reply.header('x-robots-tag', 'noindex, nofollow, noarchive')
      reply.header('x-content-type-options', 'nosniff')
      return reply.type('image/webp').send(createReadStream(filePath))
    },
  )

  app.post<{ Params: { slug: string }; Body: { password?: string } }>('/private/:slug/', {
    constraints: { host: publicHostPattern(config) },
    bodyLimit: 2048,
  }, async (request, reply) => {
    const parsed = slugSchema.safeParse(request.params.slug)
    if (!parsed.success) return reply.code(404).send({ error: 'Not found' })
    const post = await loadPrivateArticle(config.privateContentRoot, parsed.data)
    if (!post) return reply.code(404).send({ error: 'Not found' })

    // Bounded per-IP first, then a pinned global per-article budget (stops
    // distributed brute force), then per-IP+article.
    const ipRate = privateLimiter.consume(`unlock-ip:${request.ip}`, 20, 15 * 60 * 1000)
    const globalArticleRate = ipRate.allowed
      ? privateLimiter.consume(`unlock-global:${parsed.data}`, 30, 15 * 60 * 1000, { pinned: true })
      : null
    const articleRate = ipRate.allowed && globalArticleRate?.allowed
      ? privateLimiter.consume(`unlock:${request.ip}:${parsed.data}`, 5, 15 * 60 * 1000)
      : null
    const limited = !ipRate.allowed
      || (globalArticleRate !== null && !globalArticleRate.allowed)
      || (articleRate !== null && !articleRate.allowed)
    const now = new Date(options.now?.() ?? Date.now())
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow, noarchive')
    if (limited) {
      return reply.code(429).type('text/html; charset=utf-8')
        .send(unlockPage(parsed.data, '尝试次数过多，请稍后再试。'))
    }

    const candidate = typeof request.body?.password === 'string' ? request.body.password : ''
    if (!(await checkArticlePassword(post, candidate))) {
      return reply.code(401).type('text/html; charset=utf-8')
        .send(unlockPage(parsed.data, '密码不正确，请重试。'))
    }

    const token = issueGrant(database, parsed.data, post.metadata.passwordHash, now)
    reply.setCookie(grantCookieName(parsed.data), token, {
      path: `/private/${parsed.data}`,
      httpOnly: true,
      sameSite: 'strict',
      secure: config.secureCookies,
      maxAge: 24 * 60 * 60,
    })
    return reply.redirect(`/private/${parsed.data}/`, 303)
  })

  app.post<{ Params: { slug: string }; Body: { password: string } }>('/api/v1/admin/drafts/:slug/promote-private', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
    schema: {
      body: {
        type: 'object',
        required: ['password'],
        additionalProperties: false,
        properties: { password: { type: 'string', minLength: 12, maxLength: 256 } },
      },
    },
  }, async (request, reply) => {
    const slug = parseDraftSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = draftLimiter.consume(`drafts:${identity.username}:${request.ip}`, 120, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Draft write rate limit exceeded',
      })
    }
    const draft = await readDraft(config.draftsRoot, slug)
    if (!draft) return reply.code(404).send({ error: 'Draft not found' })

    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(draft.content)
    if (!match) throw new DraftError('Draft needs complete front matter to become private')
    let metadata: unknown
    try {
      metadata = parseStrictDraftYaml(match[1] ?? '')
    } catch (error) {
      if (error instanceof DraftError) throw error
      throw new DraftError('Draft front matter is not valid YAML')
    }
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      throw new DraftError('Draft front matter must be a YAML mapping')
    }
    const passwordHash = await hashArticlePassword(request.body.password)
    let parsedMetadata
    try {
      parsedMetadata = privateMetadataSchema.parse({
        ...(metadata as Record<string, unknown>),
        visibility: 'password',
        passwordHash,
      })
    } catch (error) {
      throw new DraftError(`Draft is not publishable: ${error instanceof Error ? error.message : 'invalid metadata'}`)
    }
    const body = draft.content.slice(match[0].length).trimStart()
    const source = `---\n${YAML.stringify(parsedMetadata)}---\n\n${body}`
    await promoteDraftToPrivate(config.privateContentRoot, slug, source)
    // Public → private must not leave the public source behind. The next
    // publish builds into an empty directory, so the stale public page is
    // removed from the live output at that point.
    const removedPublic = await removePublicPost(config.publicContentRoot, slug)
    if (removedPublic) invalidatePublicPageCache()
    // Rotating (or newly setting) the password revokes all previous grants.
    database.revokeGrants(slug)
    recordAudit(request, 'draft.promote-private', slug)
    return reply.send({ slug, promoted: 'private', removedPublic })
  })

  app.get('/api/v1/admin/stats', {
    preHandler: requireAdmin,
  }, async () => {
    // Aggregate counters only: no IPs, user agents or per-visitor records exist.
    const posts = await loadPublicPosts(config.publicContentRoot)
    const postsBySlug = new Map(posts.map((post) => [post.metadata.slug, post]))
    const counts = new Map(database.listViews().map((row) => [row.slug, row]))
    for (const post of posts) {
      if (!counts.has(post.metadata.slug)) {
        counts.set(post.metadata.slug, { slug: post.metadata.slug, views: 0, updated_at: '' })
      }
    }
    const articles = [...counts.values()].map((row) => {
      const post = postsBySlug.get(row.slug)
      return {
        slug: row.slug,
        title: post?.metadata.title ?? null,
        category: post?.metadata.category ?? null,
        publishedAt: post?.metadata.publishedAt ?? null,
        views: row.views,
        updatedAt: row.updated_at || null,
      }
    })
    articles.sort((a, b) => b.views - a.views || a.slug.localeCompare(b.slug))

    const categoryMap = new Map<string, { name: string; articles: number; views: number }>()
    const tagMap = new Map<string, { name: string; articles: number; views: number }>()
    for (const post of posts) {
      const views = counts.get(post.metadata.slug)?.views ?? 0
      const categoryName = post.metadata.category
      const category = categoryMap.get(categoryName) ?? { name: categoryName, articles: 0, views: 0 }
      category.articles += 1
      category.views += views
      categoryMap.set(categoryName, category)
      for (const tagName of post.metadata.tags) {
        const tag = tagMap.get(tagName) ?? { name: tagName, articles: 0, views: 0 }
        tag.articles += 1
        tag.views += views
        tagMap.set(tagName, tag)
      }
    }
    const sortAggregate = (
      left: { name: string; articles: number; views: number },
      right: { name: string; articles: number; views: number },
    ) => (
      right.articles - left.articles
      || right.views - left.views
      || left.name.localeCompare(right.name)
    )
    const categories = [...categoryMap.values()].sort(sortAggregate)
    const tags = [...tagMap.values()].sort(sortAggregate)

    return {
      totalViews: articles.reduce((sum, article) => sum + article.views, 0),
      publicArticleCount: posts.length,
      categories,
      tags,
      articles,
    }
  })

  app.get('/api/v1/admin/publish/status', {
    preHandler: requireAdmin,
  }, async () => publish.getStatus())

  app.post('/api/v1/admin/publish/build', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`publish:${identity.username}:${request.ip}`, 6, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Publish rate limit exceeded',
      })
    }
    const started = await publish.build()
    recordAudit(request, 'publish.build', started.id)
    return reply.code(202).send(started)
  })

  app.post<{ Body?: { releaseId?: string } }>('/api/v1/admin/publish/rollback', {
    preHandler: [requireAdmin, requireCsrf],
    bodyLimit: 2048,
  }, async (request, reply) => {
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`publish-rollback:${identity.username}:${request.ip}`, 6, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Rollback rate limit exceeded',
      })
    }
    const releaseId = request.body?.releaseId
    if (releaseId !== undefined && (typeof releaseId !== 'string' || !/^[a-f0-9]{12}$/.test(releaseId))) {
      throw new PublishError('Invalid release id')
    }
    const result = await publish.rollback(releaseId)
    recordAudit(request, 'publish.rollback', releaseId ?? 'previous')
    return result
  })

  app.get('/api/v1/admin/private-media', {
    preHandler: requireAdmin,
  }, async () => ({
    media: (await listMedia(config.privateMediaRoot)).map((entry) => ({
      ...entry,
      url: `/private-media${entry.url.replace('/media', '')}`,
    })),
  }))

  // The console needs a thumbnail for private media; the public site only serves
  // these files through an article grant. Admin authentication is enough here.
  app.get<{ Params: { digest: string } }>('/api/v1/admin/private-media/:digest/file', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const digest = request.params.digest
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new MediaError('Invalid media digest')
    const relative = path.posix.join(digest.slice(0, 2), digest.slice(2, 4), `${digest}.webp`)
    const filePath = await resolveMediaFile(config.privateMediaRoot, relative)
    if (!filePath) return reply.code(404).send({ error: 'Media not found' })
    reply.header('cache-control', 'private, no-store')
    reply.header('x-robots-tag', 'noindex, nofollow, noarchive')
    reply.header('x-content-type-options', 'nosniff')
    return reply.type('image/webp').send(createReadStream(filePath))
  })

  app.post('/api/v1/admin/private-media', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.code(415).send({ error: 'Expected multipart/form-data' })
    }
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`media:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Upload rate limit exceeded',
      })
    }
    const upload = await request.file()
    if (!upload) return reply.code(400).send({ error: 'No image file was provided' })
    if (upload.fieldname !== 'file') {
      upload.file.resume()
      return reply.code(400).send({ error: 'Use the "file" field' })
    }
    let input: Buffer
    try {
      input = await upload.toBuffer()
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 413) return reply.code(413).send({ error: 'Image exceeds the 12 MiB limit' })
      throw error
    }
    const processed = await processImage(input)
    const stored = await storeProcessedImage(config.privateMediaRoot, processed.data)
    recordAudit(request, 'private-media.upload', stored.url)
    reply.header('cache-control', 'no-store')
    return reply.send({
      url: `/private-media${stored.url.replace('/media', '')}`,
      width: processed.width,
      height: processed.height,
      bytes: processed.bytes,
      originalBytes: processed.originalBytes,
      sourceFormat: processed.sourceFormat,
    })
  })

  app.delete<{ Params: { digest: string } }>('/api/v1/admin/private-media/:digest', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const digest = request.params.digest
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new MediaError('Invalid media digest')
    const identity = request.adminIdentity!
    const rate = mediaLimiter.consume(`media:${identity.username}:${request.ip}`, 30, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Media rate limit exceeded',
      })
    }
    const references = await findMediaReferences(digest, [
      { store: 'private', root: config.privateContentRoot },
    ], '/private-media/')
    if (references.length > 0) {
      return reply.code(409).send({ error: 'Private media is referenced by existing content', references })
    }
    await deleteMedia(config.privateMediaRoot, digest)
    recordAudit(request, 'private-media.delete', digest)
    return reply.code(204).send()
  })

  app.get('/api/v1/admin/drafts', {
    preHandler: requireAdmin,
  }, async () => ({
    drafts: await listDrafts(config.draftsRoot),
  }))

  app.get<{ Params: { slug: string } }>('/api/v1/admin/drafts/:slug', {
    preHandler: requireAdmin,
  }, async (request, reply) => {
    const slug = parseDraftSlug(request.params.slug)
    const draft = await readDraft(config.draftsRoot, slug)
    if (!draft) return reply.code(404).send({ error: 'Draft not found' })
    reply.header('etag', `"${draft.digest}"`)
    return reply.send({ slug, content: draft.content, digest: draft.digest })
  })

  app.put<{ Params: { slug: string }; Body: { content: string } }>('/api/v1/admin/drafts/:slug', {
    preHandler: [requireAdmin, requireCsrf],
    // The JSON envelope can be larger than the 2 MiB Markdown payload limit.
    bodyLimit: 3 * MAX_DRAFT_BYTES,
    schema: {
      body: {
        type: 'object',
        required: ['content'],
        additionalProperties: false,
        properties: {
          content: { type: 'string', maxLength: MAX_DRAFT_BYTES },
        },
      },
    },
  }, async (request, reply) => {
    const slug = parseDraftSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = draftLimiter.consume(`drafts:${identity.username}:${request.ip}`, 120, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Draft write rate limit exceeded',
      })
    }
    const expected = parseIfMatch(request.headers['if-match'])
    const saved = await writeDraft(config.draftsRoot, slug, request.body.content, expected)
    recordAudit(request, 'draft.save', slug)
    reply.header('etag', `"${saved.digest}"`)
    return reply.send({ slug, digest: saved.digest })
  })

  app.delete<{ Params: { slug: string } }>('/api/v1/admin/drafts/:slug', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    const slug = parseDraftSlug(request.params.slug)
    const identity = request.adminIdentity!
    const rate = draftLimiter.consume(`drafts:${identity.username}:${request.ip}`, 120, 10 * 60 * 1000)
    if (!rate.allowed) {
      return reply.code(429).header('retry-after', rate.retryAfterSeconds).send({
        error: 'Draft write rate limit exceeded',
      })
    }
    const expected = parseIfMatch(request.headers['if-match'])
    if (expected === null) throw new DraftError('If-Match is required to delete a draft')
    await deleteDraft(config.draftsRoot, slug, expected)
    recordAudit(request, 'draft.delete', slug)
    return reply.code(204).send()
  })

  app.post<{ Params: { slug: string } }>('/api/v1/views/:slug', {    schema: {
      body: { type: 'object', additionalProperties: false, maxProperties: 0 },
    },
  }, async (request, reply) => {
    if (!isPublicClientRequest(request)) {
      return reply.code(403).send({ error: 'Public client marker required' })
    }
    const parsed = slugSchema.safeParse(request.params.slug)
    if (!parsed.success || !(await publicPageExists(parsed.data))) {
      return reply.code(404).send({ error: 'Article not found' })
    }

    const ipRate = viewLimiter.consume(`views:${request.ip}`, 120, 5 * 60 * 1000)
    if (!ipRate.allowed) {
      return reply.code(429).header('retry-after', ipRate.retryAfterSeconds).send({ error: 'Rate limit exceeded' })
    }

    // Keep one browser/network location from inflating a count on every refresh.
    // This key is memory-only and is never persisted to SQLite or request logs.
    const articleRate = viewLimiter.consume(`view:${request.ip}:${parsed.data}`, 1, 30 * 60 * 1000)
    if (!articleRate.allowed) {
      return reply.send({ views: database.getViews(parsed.data), duplicate: true })
    }

    const views = database.recordView(parsed.data)
    return reply.send({ views })
  })

  await mkdir(config.mediaRoot, { recursive: true, mode: 0o755 })
  await app.register(fastifyStatic, {
    root: config.mediaRoot,
    prefix: '/media/',
    decorateReply: false,
    index: false,
    wildcard: true,
    setHeaders(reply, filePath) {
      reply.header('cache-control', 'public, max-age=31536000, immutable')
      reply.header('x-content-type-options', 'nosniff')
      const extension = path.extname(filePath).toLowerCase()
      if (!/^\.(?:webp|jpe?g|png|gif|avif)$/i.test(extension)) {
        reply.header('content-disposition', 'attachment')
      }
    },
  })

  // Always host the public release root, even before the first publish: the
  // directory starts empty (404) and becomes live after atomic promotion.
  await mkdir(config.webOutputRoot, { recursive: true })
  await app.register(fastifyStatic, {
    root: config.webOutputRoot,
    prefix: '/',
    index: ['index.html'],
    redirect: true,
    wildcard: true,
    preCompressed: true,
    constraints: { host: publicHostPattern(config) },
    setHeaders(reply, filePath) {
      applyStaticHeaders(reply, filePath, config.webOutputRoot, '_next/static/')
    },
  })

  if (config.serveAdminStatic && config.adminOrigin
    && !existsSync(path.join(config.adminOutputRoot, 'index.html'))) {
    app.log.warn('Admin static hosting is enabled but the admin build index is missing')
  }

  if (config.serveAdminStatic && config.adminOrigin && existsSync(path.join(config.adminOutputRoot, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: config.adminOutputRoot,
      prefix: '/',
      decorateReply: false,
      index: ['index.html'],
      redirect: true,
      wildcard: true,
      preCompressed: true,
      constraints: { host: hostPattern(config.adminOrigin) },
      setHeaders(reply, filePath) {
        applyStaticHeaders(reply, filePath, config.adminOutputRoot, 'assets/', [], true, true)
      },
    })
  }

  app.addHook('onClose', async () => {
    await backupScheduler.stop()
    database.close()
  })

  return app
}
