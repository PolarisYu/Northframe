import { existsSync } from 'node:fs'
import path from 'node:path'
import Fastify, { LogController, type FastifyError } from 'fastify'
import fastifyStatic from '@fastify/static'
import { loadPublicPosts, slugSchema } from '@northframe/content'
import { loadConfig } from './config'
import { openDatabase } from './database'
import { BoundedRateLimiter } from './rate-limit'
import { installSecurityHooks, isPublicClientRequest, staticContentSecurityPolicy } from './security'

export async function buildApp(env: NodeJS.ProcessEnv = process.env) {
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
  const limiter = new BoundedRateLimiter()

  installSecurityHooks(app, config)

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    service: 'northframe',
    version: '0.1.0-alpha.0',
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

    const ipRate = limiter.consume(`views:${request.ip}`, 120, 5 * 60 * 1000)
    if (!ipRate.allowed) {
      return reply.code(429).header('retry-after', ipRate.retryAfterSeconds).send({ error: 'Rate limit exceeded' })
    }

    // Keep one browser/network location from inflating a count on every refresh.
    // This key is memory-only and is never persisted to SQLite or request logs.
    const articleRate = limiter.consume(`view:${request.ip}:${parsed.data}`, 1, 30 * 60 * 1000)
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
