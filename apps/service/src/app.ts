import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import Fastify, { LogController, type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyMultipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { loadPublicPosts, slugSchema } from '@northframe/content'
import { loadConfig, type AppConfig } from './config'
import { AuthService } from './auth'
import { openDatabase } from './database'
import { processImage, storeProcessedImage, MAX_UPLOAD_BYTES, MediaError } from './media'
import { BoundedRateLimiter } from './rate-limit'
import { installSecurityHooks, isPublicClientRequest, staticContentSecurityPolicy } from './security'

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
) {
  const relative = path.relative(root, filePath)
    .split(path.sep).join('/')
    .replace(/\.(br|gz)$/i, '')
  if (relative.startsWith(immutablePrefix)) {
    reply.header('cache-control', 'public, max-age=31536000, immutable')
  } else if (relative.endsWith('.html')) {
    reply.header('cache-control', noStoreHtml ? 'no-store' : 'public, max-age=0, must-revalidate')
  } else {
    reply.header('cache-control', 'public, max-age=3600')
  }
  const contentSecurityPolicy = staticContentSecurityPolicy(filePath, extraScriptHashes)
  if (contentSecurityPolicy) reply.header('content-security-policy', contentSecurityPolicy)
}

export async function buildApp(
  env: NodeJS.ProcessEnv = process.env,
  options: { now?: () => number } = {},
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
  const database = openDatabase(config.storageRoot)
  const posts = await loadPublicPosts(config.publicContentRoot)
  const publicSlugs = new Set(posts.map((post) => post.metadata.slug))
  const authLimiter = new BoundedRateLimiter(2_000)
  const viewLimiter = new BoundedRateLimiter(10_000)
  const mediaLimiter = new BoundedRateLimiter(500)
  const auth = new AuthService(config, database, authLimiter, options.now)

  await app.register(fastifyCookie)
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

  async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    const identity = await auth.authenticate(request)
    if (!identity) {
      return reply.code(401).send({ error: 'Authentication required' })
    }
    request.adminIdentity = identity
  }

  async function requireCsrf(request: FastifyRequest, reply: FastifyReply) {
    const identity = request.adminIdentity
    if (!identity || !auth.hasValidCsrf(identity, request)) {
      return reply.code(403).send({ error: 'Invalid CSRF token' })
    }
  }

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    service: 'northframe',
    version: '0.1.0-alpha.0',
  }))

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
    return auth.login(request.body.username, request.body.password, request, reply)
  })

  app.get('/api/v1/auth/session', async (request, reply) => {
    return auth.session(request, reply)
  })

  app.post('/api/v1/auth/logout', {
    preHandler: [requireAdmin, requireCsrf],
  }, async (request, reply) => {
    return auth.logout(request.adminIdentity!, reply)
  })

  app.get('/api/v1/admin/overview', {
    preHandler: requireAdmin,
  }, async () => ({
    capabilities: {
      editorWrite: false,
      mediaUpload: true,
      publish: false,
      mcp: false,
    },
    publicArticleCount: posts.length,
  }))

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

  app.post<{ Params: { slug: string } }>('/api/v1/views/:slug', {
    schema: {
      body: { type: 'object', additionalProperties: false, maxProperties: 0 },
    },
  }, async (request, reply) => {
    if (!isPublicClientRequest(request)) {
      return reply.code(403).send({ error: 'Public client marker required' })
    }
    const parsed = slugSchema.safeParse(request.params.slug)
    if (!parsed.success || !publicSlugs.has(parsed.data)) {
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
    setHeaders(reply) {
      reply.header('cache-control', 'public, max-age=31536000, immutable')
      reply.header('x-content-type-options', 'nosniff')
    },
  })

  if (existsSync(path.join(config.webOutputRoot, 'index.html'))) {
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
  }

  if (config.serveAdminStatic && config.adminOrigin
    && !existsSync(path.join(config.adminOutputRoot, 'index.html'))) {
    app.log.warn('Admin static hosting is enabled but the admin build index is missing')
  }

  if (config.serveAdminStatic && config.adminOrigin && existsSync(path.join(config.adminOutputRoot, 'index.html'))) {
    // Vditor injects its icon sprite as an inline script; allow exactly that
    // pinned build by content hash instead of enabling unsafe-inline.
    const iconScript = path.join(
      config.adminOutputRoot, 'vendor', 'vditor', 'dist', 'js', 'icons', 'ant.js',
    )
    const adminInlineHashes = existsSync(iconScript)
      ? [createHash('sha256').update(readFileSync(iconScript)).digest('base64')]
      : []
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
        applyStaticHeaders(reply, filePath, config.adminOutputRoot, 'assets/', adminInlineHashes, true)
      },
    })
  }

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({ error: 'Not found' })
  })

  app.setErrorHandler(async (error: FastifyError, _request, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500
    if (statusCode === 500) app.log.error({ err: error }, 'request failed')
    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'Internal server error' : error.message,
    })
  })

  app.addHook('onClose', async () => {
    database.close()
  })

  return app
}
