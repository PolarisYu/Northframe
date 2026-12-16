import { isIP } from 'node:net'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'
import type { openDatabase } from './database'
import type { BoundedRateLimiter } from './rate-limit'
import { digestsEqual, hashPassword, randomToken, tokenDigest, verifyPassword } from './password'

const IDLE_SESSION_MS = 24 * 60 * 60 * 1000
const ABSOLUTE_SESSION_MS = 7 * 24 * 60 * 60 * 1000
const TOUCH_INTERVAL_MS = 5 * 60 * 1000
const LOGIN_WINDOW_MS = 15 * 60 * 1000

/**
 * Group addresses into /24 (IPv4) or /64 (IPv6) buckets so one host cannot
 * rotate through a subnet cheaply, without a global unauthenticated bucket
 * that lets a few requests lock the administrator out of the console.
 */
function loginSubnet(ip: string) {
  const normalized = ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip
  const family = isIP(normalized)
  if (family === 4) {
    return `${normalized.split('.').slice(0, 3).join('.')}.0/24`
  }
  if (family === 6) {
    const [head = '', tail] = normalized.toLowerCase().split('::')
    const headParts = head ? head.split(':') : []
    const tailParts = tail !== undefined ? tail.split(':') : []
    const fill = tail !== undefined ? Math.max(0, 8 - headParts.length - tailParts.length) : 0
    const parts = [
      ...headParts,
      ...Array.from({ length: fill }, () => '0'),
      ...tailParts,
    ].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '') || '0')
    return `${parts.join(':')}::/64`
  }
  return normalized
}

export class AccountError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'AccountError'
  }
}

export interface AdminAccountSummary {
  username: string
  source: 'environment' | 'database'
  updatedAt: string | null
  mcp: { enabled: boolean; status: 'design' | 'ready' }
}

interface AdminCredentials {
  username: string
  passwordHash: string
  source: AdminAccountSummary['source']
  updatedAt: string | null
}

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
    // Environment credentials are the recovery source. Changing either the
    // configured username or hash deliberately resets a database override, so an
    // operator can always recover access from the deployment environment.
    const envVersion = tokenDigest(`${config.admin.username}\0${config.admin.passwordHash}`)
    if (database.getMetadata('admin_env_version') !== envVersion) {
      database.clearAdminAccount()
      database.setMetadata('admin_env_version', envVersion)
    }
    const effective = this.currentCredentials()
    const credentialVersion = tokenDigest(`${effective.username}\0${effective.passwordHash}`)
    if (database.getMetadata('admin_credential_version') !== credentialVersion) {
      database.revokeAllSessions(new Date(this.now()).toISOString())
      database.setMetadata('admin_credential_version', credentialVersion)
    }
    database.deleteExpiredSessions(new Date(this.now()).toISOString())
  }

  private currentCredentials(): AdminCredentials {
    const stored = this.database.getAdminAccount()
    if (stored) {
      return {
        username: stored.username,
        passwordHash: stored.password_hash,
        source: 'database',
        updatedAt: stored.updated_at,
      }
    }
    return {
      username: this.config.admin.username,
      passwordHash: this.config.admin.passwordHash,
      source: 'environment',
      updatedAt: null,
    }
  }

  account(): AdminAccountSummary {
    const credentials = this.currentCredentials()
    return {
      username: credentials.username,
      source: credentials.source,
      updatedAt: credentials.updatedAt,
      mcp: {
        enabled: this.config.mcpEnabled,
        status: this.config.mcpTokenPepper ? 'ready' : 'design',
      },
    }
  }

  async changeCredentials(
    input: { currentPassword: string; username?: string; newPassword?: string },
    reply: FastifyReply,
  ) {
    if (!this.config.admin.configured) {
      throw new AccountError('管理员认证尚未配置', 503)
    }
    const current = this.currentCredentials()
    if (!(await verifyPassword(input.currentPassword, current.passwordHash))) {
      throw new AccountError('当前密码不正确。', 401)
    }

    const username = input.username?.trim() || current.username
    if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(username)) {
      throw new AccountError('用户名只能包含 1–64 个字母、数字、点、短横线或下划线。')
    }
    const newPassword = input.newPassword ?? ''
    if (newPassword.length > 0 && (newPassword.length < 16 || newPassword.length > 256)) {
      throw new AccountError('新密码需为 16–256 个字符。')
    }
    if (username === current.username && newPassword.length === 0) {
      throw new AccountError('用户名和新密码都没有变化。')
    }

    let passwordHash = current.passwordHash
    if (newPassword.length > 0) {
      try {
        passwordHash = await hashPassword(newPassword)
      } catch {
        throw new AccountError('新密码需为 16–256 个字符。')
      }
    }
    const updatedAt = new Date(this.now()).toISOString()
    this.database.setAdminAccount({ username, passwordHash, updatedAt })
    this.database.setMetadata(
      'admin_credential_version',
      tokenDigest(`${username}\0${passwordHash}`),
    )
    this.database.revokeAllSessions(updatedAt)
    this.clearCookies(reply)
    return {
      relogin: true as const,
      username,
      source: 'database' as const,
      updatedAt,
    }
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
    const credentials = this.currentCredentials()

    const accountKey = `login-account:${request.ip}:${credentials.username}`
    const ipKey = `login-ip:${request.ip}`
    const subnetKey = `login-subnet:${loginSubnet(request.ip)}`
    // Bounded per-IP, per-subnet and per-IP/account budgets. There is deliberately
    // no unauthenticated global bucket: a small number of wrong-password requests
    // from unrelated addresses must never be able to lock the administrator out.
    const ipRate = this.limiter.consume(ipKey, 20, LOGIN_WINDOW_MS)
    if (!ipRate.allowed) {
      return reply.code(429).header('retry-after', ipRate.retryAfterSeconds).send({ error: 'Too many login attempts' })
    }
    const subnetRate = this.limiter.consume(subnetKey, 60, LOGIN_WINDOW_MS)
    if (!subnetRate.allowed) {
      return reply.code(429).header('retry-after', subnetRate.retryAfterSeconds).send({ error: 'Too many login attempts' })
    }
    const accountRate = this.limiter.consume(accountKey, 5, LOGIN_WINDOW_MS)
    if (!accountRate.allowed) {
      return reply.code(429).header('retry-after', accountRate.retryAfterSeconds).send({ error: 'Too many login attempts' })
    }

    const usernameMatches = digestsEqual(
      tokenDigest(username),
      tokenDigest(credentials.username),
    )
    const passwordMatches = await verifyPassword(password, credentials.passwordHash)
    if (!usernameMatches || !passwordMatches) {
      return reply.code(401).send({ error: 'Invalid username or password' })
    }

    this.limiter.reset(accountKey, ipKey, subnetKey)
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
      username: credentials.username,
      createdAt: new Date(createdAt).toISOString(),
      idleExpiresAt: new Date(createdAt + IDLE_SESSION_MS).toISOString(),
      absoluteExpiresAt: new Date(absoluteExpiresAt).toISOString(),
    })
    this.database.pruneSessions(credentials.username)
    this.setCookies(reply, sessionToken, csrfToken, absoluteExpiresAt)

    return {
      user: { username: credentials.username },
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
