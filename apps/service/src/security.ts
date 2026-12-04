import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'

const BASE_CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
].join('; ')

export function installSecurityHooks(app: FastifyInstance, config: AppConfig) {
  app.addHook('onRequest', async (request, reply) => {
    const host = request.headers.host
    if (!host || !allowedHost(host, config.allowedHosts)) {
      return reply.code(400).send({ error: 'Invalid Host header' })
    }

    reply
      .header('x-content-type-options', 'nosniff')
      .header('x-frame-options', 'DENY')
      .header('referrer-policy', 'strict-origin-when-cross-origin')
      .header('cross-origin-opener-policy', 'same-origin')
      .header('cross-origin-resource-policy', 'same-origin')
      .header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
      .header('content-security-policy', `${BASE_CSP}; script-src 'self'`)

    if (config.production) {
      reply.header('strict-transport-security', 'max-age=31536000')
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const fetchSite = request.headers['sec-fetch-site']
      if (fetchSite === 'cross-site') {
        return reply.code(403).send({ error: 'Cross-site request rejected' })
      }
      const origin = request.headers.origin
      if (!origin || !config.allowedOrigins.has(origin)) {
        return reply.code(403).send({ error: 'Request origin rejected' })
      }
    }
  })

  // Run after route decoding/matching so percent-encoded admin paths cannot
  // bypass hostname isolation or no-store handling.
  app.addHook('preHandler', async (request, reply) => {
    const routeUrl = request.routeOptions.url ?? ''
    const adminRoute = routeUrl.startsWith('/api/v1/auth') || routeUrl.startsWith('/api/v1/admin')
    if (!adminRoute) return

    reply.header('cache-control', 'no-store')
    reply.header('x-robots-tag', 'noindex, nofollow, noarchive')

    if (config.adminOrigin) {
      const host = request.headers.host ?? ''
      const requestHostname = new URL(`http://${host}`).hostname.toLowerCase()
      const adminHostname = new URL(config.adminOrigin).hostname.toLowerCase()
      if (requestHostname !== adminHostname) {
        return reply.code(404).send({ error: 'Not found' })
      }
    }
  })
}

function allowedHost(host: string, allowedHosts: Set<string>) {
  if (!/^(?:\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(host)) return false
  try {
    const hostname = new URL(`http://${host}`).hostname.toLowerCase()
    const normalized = hostname.startsWith('[') && hostname.endsWith(']')
      ? hostname.slice(1, -1)
      : hostname
    return allowedHosts.has(normalized)
  } catch {
    return false
  }
}

export function staticContentSecurityPolicy(filePath: string, extraScriptHashes: string[] = []) {
  if (!filePath.endsWith('.html')) return null
  const html = readFileSync(filePath, 'utf8')
  const hashes = new Set<string>()
  for (const match of html.matchAll(/<script(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/script>/gi)) {
    const attributes = match.groups?.attributes ?? ''
    if (/\bsrc\s*=/i.test(attributes)) continue
    const body = match.groups?.body ?? ''
    const digest = createHash('sha256').update(body).digest('base64')
    hashes.add(`'sha256-${digest}'`)
  }
  for (const hash of extraScriptHashes) hashes.add(`'sha256-${hash}'`)
  return `${BASE_CSP}; script-src 'self' ${[...hashes].join(' ')}`
}

export function isPublicClientRequest(request: FastifyRequest) {
  return request.headers['x-northframe-client'] === 'public'
}
