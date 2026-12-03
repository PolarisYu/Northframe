import { existsSync } from 'node:fs'
import path from 'node:path'
import Fastify, { LogController, type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyStatic from '@fastify/static'
import { loadPublicPosts, slugSchema } from '@northframe/content'
import { loadConfig } from './config'
import { AuthService } from './auth'
import { openDatabase } from './database'
import { BoundedRateLimiter } from './rate-limit'
import { installSecurityHooks, isPublicClientRequest, staticContentSecurityPolicy } from './security'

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
  const auth = new AuthService(config, database, authLimiter, options.now)

  await app.register(fastifyCookie)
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
      publish: false,
      mcp: false,
    },
    publicArticleCount: posts.length,
  }))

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

  if (existsSync(path.join(config.webOutputRoot, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: config.webOutputRoot,
      prefix: '/',
      index: ['index.html'],
      redirect: true,
      wildcard: true,
      setHeaders(reply, filePath) {
        // Security hooks supply common headers; this adds per-document script hashes.
        const contentSecurityPolicy = staticContentSecurityPolicy(filePath)
        if (contentSecurityPolicy) {
          reply.header('content-security-policy', contentSecurityPolicy)
        }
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
