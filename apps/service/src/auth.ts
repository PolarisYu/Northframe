import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'
import type { openDatabase } from './database'
import type { BoundedRateLimiter } from './rate-limit'
import { digestsEqual, randomToken, tokenDigest, verifyPassword } from './password'

const IDLE_SESSION_MS = 24 * 60 * 60 * 1000
const ABSOLUTE_SESSION_MS = 7 * 24 * 60 * 60 * 1000
const TOUCH_INTERVAL_MS = 5 * 60 * 1000
const LOGIN_WINDOW_MS = 15 * 60 * 1000

export interface AdminIdentity {
  id: number
  username: string
  tokenHash: string
  csrfHash: string
  csrfToken: string | null
}

declare module 'fastify' {
  interface FastifyRequest {
    adminIdentity?: AdminIdentity
  }
}

type Database = ReturnType<typeof openDatabase>

export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: Database,
    private readonly limiter: BoundedRateLimiter,
    private readonly now: () => number = Date.now,
  ) {
    if (!config.admin.configured) {
      database.revokeAllSessions(new Date(this.now()).toISOString())
      database.deleteExpiredSessions(new Date(this.now()).toISOString())
      return
    }
    const credentialVersion = tokenDigest(`${config.admin.username}\0${config.admin.passwordHash}`)
    if (database.getMetadata('admin_credential_version') !== credentialVersion) {
      database.revokeAllSessions(new Date(this.now()).toISOString())
      database.setMetadata('admin_credential_version', credentialVersion)
    }
    database.deleteExpiredSessions(new Date(this.now()).toISOString())
  }

  get cookieName() {
    return this.config.production ? '__Host-nf_admin' : 'nf_admin'
  }

  get csrfCookieName() {
    return this.config.production ? '__Host-nf_csrf' : 'nf_csrf'
  }

  async login(username: string, password: string, request: FastifyRequest, reply: FastifyReply) {
    if (!this.config.admin.configured) {
      return reply.code(503).send({ error: 'Administrator authentication is not configured' })
    }

    const accountKey = `login-account:${request.ip}:${this.config.admin.username}`
    const ipKey = `login-ip:${request.ip}`
    const ipRate = this.limiter.consume(ipKey, 20, LOGIN_WINDOW_MS)
    if (!ipRate.allowed) {
      return reply.code(429).header('retry-after', ipRate.retryAfterSeconds).send({ error: 'Too many login attempts' })
    }
    const accountRate = this.limiter.consume(accountKey, 5, LOGIN_WINDOW_MS)
    if (!accountRate.allowed) {
      return reply.code(429).header('retry-after', accountRate.retryAfterSeconds).send({ error: 'Too many login attempts' })
    }

    const usernameMatches = digestsEqual(
      tokenDigest(username),
      tokenDigest(this.config.admin.username),
    )
    const passwordMatches = await verifyPassword(password, this.config.admin.passwordHash)
    if (!usernameMatches || !passwordMatches) {
      return reply.code(401).send({ error: 'Invalid username or password' })
    }

    this.limiter.reset(accountKey, ipKey)
    const previousToken = request.cookies[this.cookieName]
    if (previousToken) {
      this.database.revokeSession(tokenDigest(previousToken), new Date(this.now()).toISOString())
    }

    const createdAt = this.now()
    const absoluteExpiresAt = createdAt + ABSOLUTE_SESSION_MS
    const sessionToken = randomToken()
    const csrfToken = randomToken()
    const tokenHash = tokenDigest(sessionToken)
    const csrfHash = tokenDigest(csrfToken)

    this.database.createSession({
      tokenHash,
      csrfHash,
      username: this.config.admin.username,
      createdAt: new Date(createdAt).toISOString(),
      idleExpiresAt: new Date(createdAt + IDLE_SESSION_MS).toISOString(),
      absoluteExpiresAt: new Date(absoluteExpiresAt).toISOString(),
    })
    this.database.pruneSessions(this.config.admin.username)
    this.setCookies(reply, sessionToken, csrfToken, absoluteExpiresAt)

    return {
      user: { username: this.config.admin.username },
      csrfToken,
    }
  }

  async authenticate(request: FastifyRequest): Promise<AdminIdentity | null> {
    if (!this.config.admin.configured) return null
    const sessionToken = request.cookies[this.cookieName]
    if (!sessionToken || sessionToken.length > 128) return null

    const tokenHash = tokenDigest(sessionToken)
    const row = this.database.findSession(tokenHash, new Date(this.now()).toISOString())
    if (!row) return null

    const csrfToken = request.cookies[this.csrfCookieName] ?? null
    const csrfMatches = csrfToken !== null && digestsEqual(tokenDigest(csrfToken), row.csrf_hash)
    const lastSeenAt = Date.parse(row.last_seen_at)
    if (this.now() - lastSeenAt >= TOUCH_INTERVAL_MS) {
      const absoluteExpiry = Date.parse(row.created_at) + ABSOLUTE_SESSION_MS
      const idleExpiry = Math.min(this.now() + IDLE_SESSION_MS, absoluteExpiry)
      this.database.touchSession(
        row.id,
        new Date(this.now()).toISOString(),
        new Date(idleExpiry).toISOString(),
      )
    }

    return {
      id: row.id,
      username: row.username,
      tokenHash,
      csrfHash: row.csrf_hash,
      csrfToken: csrfMatches ? csrfToken : null,
    }
  }

  async session(request: FastifyRequest, reply: FastifyReply) {
    if (!this.config.admin.configured) {
      this.clearCookies(reply)
      return { configured: false, authenticated: false }
    }
    const identity = await this.authenticate(request)
    if (!identity || !identity.csrfToken) {
      this.clearCookies(reply)
      return { configured: true, authenticated: false }
    }
    return {
      configured: true,
      authenticated: true,
      user: { username: identity.username },
      csrfToken: identity.csrfToken,
    }
  }

  async logout(identity: AdminIdentity, reply: FastifyReply) {
    this.database.revokeSession(identity.tokenHash, new Date(this.now()).toISOString())
    this.clearCookies(reply)
    return reply.code(204).send()
  }

  hasValidCsrf(identity: AdminIdentity, request: FastifyRequest) {
    if (!identity.csrfToken) return false
    const candidate = request.headers['x-csrf-token']
    return typeof candidate === 'string' && candidate.length <= 128 &&
      digestsEqual(tokenDigest(candidate), identity.csrfHash)
  }

  private setCookies(reply: FastifyReply, sessionToken: string, csrfToken: string, expiresAt: number) {
    const shared = {
      path: '/',
      secure: this.config.secureCookies,
      sameSite: 'strict' as const,
      maxAge: Math.max(1, Math.floor((expiresAt - this.now()) / 1000)),
    }
    reply.setCookie(this.cookieName, sessionToken, { ...shared, httpOnly: true })
    reply.setCookie(this.csrfCookieName, csrfToken, { ...shared, httpOnly: false })
  }

  private clearCookies(reply: FastifyReply) {
    const shared = { path: '/', secure: this.config.secureCookies, sameSite: 'strict' as const }
    reply.clearCookie(this.cookieName, shared)
    reply.clearCookie(this.csrfCookieName, shared)
  }
}
