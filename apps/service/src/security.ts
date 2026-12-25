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

const ADMIN_CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "form-action 'none'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
].join('; ')

function pathnameOf(url: string) {
  const raw = url.split('?', 1)[0] ?? ''
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function isAdminRoute(request: FastifyRequest) {
  const routeUrl = request.routeOptions?.url ?? ''
  if (routeUrl.startsWith('/api/v1/auth') || routeUrl.startsWith('/api/v1/admin')) return true
  const pathname = pathnameOf(request.url)
  return pathname === '/api/v1/auth' || pathname.startsWith('/api/v1/auth/')
    || pathname === '/api/v1/admin' || pathname.startsWith('/api/v1/admin/')
}

function isMcpRoute(request: FastifyRequest) {
  const pathname = pathnameOf(request.url)
  return pathname === '/mcp' || pathname === '/mcp/'
}

function requestHostname(host: string) {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function rejectCrossSiteFetch(request: FastifyRequest) {
  const fetchSite = request.headers['sec-fetch-site']
  return fetchSite !== undefined && fetchSite !== 'same-origin'
}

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

    if (isMcpRoute(request)) {
      reply.header('cache-control', 'no-store')
      reply.header('x-robots-tag', 'noindex, nofollow, noarchive')
      if (!config.mcpEnabled) return reply.code(404).send({ error: 'Not found' })
      const expectedOrigin = config.mcpOrigin ?? config.adminOrigin
      if (!expectedOrigin) return reply.code(404).send({ error: 'Not found' })
      if (requestHostname(host) !== new URL(expectedOrigin).hostname.toLowerCase()) {
        return reply.code(404).send({ error: 'Not found' })
      }
      // Non-browser MCP clients authenticate with a bearer token and may omit
      // Origin/Sec-Fetch-Site. Browsers must still be same-origin; no CORS is opened.
      if (rejectCrossSiteFetch(request)) {
        return reply.code(403).send({ error: 'Cross-site request rejected' })
      }
      if (request.headers.origin !== undefined && request.headers.origin !== expectedOrigin) {
        return reply.code(403).send({ error: 'Request origin rejected' })
      }
      return
    }

    const adminRoute = isAdminRoute(request)
    if (adminRoute) {
      reply
        .header('cache-control', 'no-store')
        .header('x-robots-tag', 'noindex, nofollow, noarchive')
      if (config.adminOrigin) {
        const adminHostname = new URL(config.adminOrigin).hostname.toLowerCase()
        if (requestHostname(host) !== adminHostname) {
          return reply.code(404).send({ error: 'Not found' })
        }
      }
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (adminRoute) {
        if (rejectCrossSiteFetch(request)) {
          return reply.code(403).send({ error: 'Cross-site request rejected' })
        }
        // Admin mutations are strictly same-origin with the configured admin
        // origin. When auth is not configured the public origin is the only
        // origin accepted; the route still fails closed with 401/503.
        const expectedAdminOrigin = config.adminOrigin ?? config.publicOrigin
        if (request.headers.origin !== expectedAdminOrigin) {
          return reply.code(403).send({ error: 'Request origin rejected' })
        }
        return
      }

      if (rejectCrossSiteFetch(request)) {
        return reply.code(403).send({ error: 'Cross-site request rejected' })
      }
      if (request.headers.origin !== config.publicOrigin) {
        return reply.code(403).send({ error: 'Request origin rejected' })
      }
    }
  })

  // Defense-in-depth for already matched admin routes. Host isolation,
  // no-store and X-Robots-Tag are also applied in onRequest so rejected or
  // schema-invalid requests never bypass those headers.
  app.addHook('preHandler', async (request, reply) => {
    const routeUrl = request.routeOptions.url ?? ''
    const adminRoute = routeUrl.startsWith('/api/v1/auth') || routeUrl.startsWith('/api/v1/admin')
    if (!adminRoute) return

    reply.header('cache-control', 'no-store')
    reply.header('x-robots-tag', 'noindex, nofollow, noarchive')

    if (config.adminOrigin) {
      const host = request.headers.host ?? ''
      const requestHost = requestHostname(host)
      const adminHostname = new URL(config.adminOrigin).hostname.toLowerCase()
      if (requestHost !== adminHostname) {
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

export function staticContentSecurityPolicy(
  filePath: string,
  extraScriptHashes: string[] = [],
  options: { admin?: boolean } = {},
) {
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
  const base = options.admin ? ADMIN_CSP : BASE_CSP
  return `${base}; script-src 'self' ${[...hashes].join(' ')}`.trimEnd()
}

export function isPublicClientRequest(request: FastifyRequest) {
  return request.headers['x-northframe-client'] === 'public'
}
