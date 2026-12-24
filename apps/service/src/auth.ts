import { createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'
import type { openDatabase } from './database'
import { OidcError, OidcService } from './oidc'
import type { BoundedRateLimiter } from './rate-limit'
import { digestsEqual, hashPassword, randomToken, tokenDigest, verifyPassword } from './password'
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUri,
  verifyTotp,
} from './totp'
import {
  toBase64Url,
  verifyAssertion,
  verifyRegistration,
  WebAuthnError,
  type WebAuthnAssertionResponse,
  type WebAuthnRegistrationResponse,
} from './webauthn'

const TOUCH_INTERVAL_MS = 5 * 60 * 1000
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const CHALLENGE_TTL_MS = 5 * 60 * 1000
const OIDC_STATE_TTL_MS = 10 * 60 * 1000
const MAX_CHALLENGE_ATTEMPTS = 5
const IDLE_POLICY_KEY = 'admin_idle_timeout_minutes'
const MIN_IDLE_MINUTES = 5
const MAX_IDLE_MINUTES = 10_080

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

function sanitizeUserAgent(value: string | undefined) {
  return (value ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 200)
}

function timingSafeStringEqual(left: string, right: string) {
  return left.length === right.length && digestsEqual(tokenDigest(left), tokenDigest(right))
}

export class AccountError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'AccountError'
  }
}

export interface SessionPolicy {
  idleTimeoutMinutes: number
  idleTimeoutSource: 'account' | 'environment'
  defaultIdleTimeoutMinutes: number
  absoluteTimeoutHours: number
}

export interface AccountSecuritySummary extends SessionPolicy {
  totpEnabled: boolean
  pendingTotp: boolean
  recoveryCodesRemaining: number
  passkeyCount: number
  oidcEnabled: boolean
  oidcLabel: string | null
}

export interface AdminAccountSummary {
  username: string
  source: 'environment' | 'database'
  updatedAt: string | null
  mcp: { enabled: boolean; status: 'design' | 'ready' }
  security: AccountSecuritySummary
}

export interface AdminPasskeySummary {
  id: number
  label: string
  transports: string[]
  createdAt: string
  lastUsedAt: string | null
}

export interface AdminSessionSummary {
  id: number
  authMethod: string
  userAgent: string
  createdAt: string
  lastSeenAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  current: boolean
}

export interface IssuedSession {
  user: { username: string }
  csrfToken: string
  session: { idleTimeoutMinutes: number; absoluteExpiresAt: string }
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
  authMethod: string
  userAgent: string
  idleExpiresAt: string
  absoluteExpiresAt: string
}

declare module 'fastify' {
  interface FastifyRequest {
    adminIdentity?: AdminIdentity
  }
}

type Database = ReturnType<typeof openDatabase>

interface ChallengeRow {
  id: number
  token_hash: string
  kind: string
  username: string
  payload: string
  attempts: number
  created_at: string
  expires_at: string
}

export class AuthService {
  private readonly oidc: OidcService

  constructor(
    private readonly config: AppConfig,
    private readonly database: Database,
    private readonly limiter: BoundedRateLimiter,
    private readonly now: () => number = Date.now,
    oidc?: OidcService,
  ) {
    this.oidc = oidc ?? new OidcService(config.oidc, config.production, now)
    if (!config.admin.configured) {
      database.revokeAllSessions(new Date(this.now()).toISOString())
      database.deleteExpiredSessions(new Date(this.now()).toISOString())
      return
    }
    // Environment credentials are the recovery source. Changing either the
    // configured username or hash deliberately resets a database override, so an
    // operator can always recover access from the deployment environment. It also
    // resets enrolled MFA factors and passkeys so a lost device cannot lock the
    // operator out after rotating the environment credentials.
    const envVersion = tokenDigest(`${config.admin.username}\0${config.admin.passwordHash}`)
    if (database.getMetadata('admin_env_version') !== envVersion) {
      database.clearAdminAccount()
      database.clearAuthFactors()
      database.setMetadata('admin_env_version', envVersion)
    }
    const effective = this.currentCredentials()
    const credentialVersion = tokenDigest(`${effective.username}\0${effective.passwordHash}`)
    if (database.getMetadata('admin_credential_version') !== credentialVersion) {
      database.revokeAllSessions(new Date(this.now()).toISOString())
      database.setMetadata('admin_credential_version', credentialVersion)
    }
    database.deleteExpiredSessions(new Date(this.now()).toISOString())
    database.pruneChallenges(new Date(this.now()).toISOString())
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

  private get absoluteTimeoutMs() {
    return this.config.admin.absoluteTimeoutHours * 60 * 60 * 1000
  }

  private maxIdleTimeoutMinutes() {
    return Math.max(MIN_IDLE_MINUTES, Math.min(MAX_IDLE_MINUTES, this.config.admin.absoluteTimeoutHours * 60))
  }

  private idlePolicy(): SessionPolicy {
    const storedRaw = this.database.getMetadata(IDLE_POLICY_KEY)
    const stored = storedRaw === undefined ? Number.NaN : Number(storedRaw)
    if (Number.isInteger(stored) && stored >= MIN_IDLE_MINUTES && stored <= this.maxIdleTimeoutMinutes()) {
      return {
        idleTimeoutMinutes: stored,
        idleTimeoutSource: 'account',
        defaultIdleTimeoutMinutes: this.config.admin.idleTimeoutMinutes,
        absoluteTimeoutHours: this.config.admin.absoluteTimeoutHours,
      }
    }
    return {
      idleTimeoutMinutes: this.config.admin.idleTimeoutMinutes,
      idleTimeoutSource: 'environment',
      defaultIdleTimeoutMinutes: this.config.admin.idleTimeoutMinutes,
      absoluteTimeoutHours: this.config.admin.absoluteTimeoutHours,
    }
  }

  private effectiveIdleTimeoutMs() {
    return this.idlePolicy().idleTimeoutMinutes * 60 * 1000
  }

  account(): AdminAccountSummary {
    const credentials = this.currentCredentials()
    const totp = this.database.getTotp()
    const policy = this.idlePolicy()
    return {
      username: credentials.username,
      source: credentials.source,
      updatedAt: credentials.updatedAt,
      mcp: {
        enabled: this.config.mcpEnabled,
        status: this.config.mcpTokenPepper ? 'ready' : 'design',
      },
      security: {
        ...policy,
        totpEnabled: Boolean(totp?.confirmed_at && totp.secret),
        pendingTotp: Boolean(!totp?.confirmed_at && totp?.pending_secret),
        recoveryCodesRemaining: this.database.countRecoveryCodes(),
        passkeyCount: this.database.listPasskeys().length,
        oidcEnabled: this.config.oidc.enabled,
        oidcLabel: this.config.oidc.enabled ? this.config.oidc.label : null,
      },
    }
  }

  authConfig() {
    if (!this.config.admin.configured) {
      return {
        configured: false,
        oidc: { enabled: false, label: this.config.oidc.label },
        passkeyLoginAvailable: false,
      }
    }
    return {
      configured: true,
      oidc: {
        enabled: this.config.oidc.enabled,
        label: this.config.oidc.label,
      },
      passkeyLoginAvailable: this.database.listPasskeys().length > 0,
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
    this.database.clearChallenges()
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

  get oidcCookieName() {
    return this.config.production ? '__Host-nf_oidc' : 'nf_oidc'
  }

  private loginKeys(request: FastifyRequest, username: string) {
    return {
      accountKey: `login-account:${request.ip}:${username}`,
      ipKey: `login-ip:${request.ip}`,
      subnetKey: `login-subnet:${loginSubnet(request.ip)}`,
    }
  }

  private resetLoginLimits(request: FastifyRequest, username: string) {
    const keys = this.loginKeys(request, username)
    this.limiter.reset(keys.accountKey, keys.ipKey, keys.subnetKey)
  }

  async login(username: string, password: string, request: FastifyRequest, reply: FastifyReply) {
    if (!this.config.admin.configured) {
      return reply.code(503).send({ error: 'Administrator authentication is not configured' })
    }
    const credentials = this.currentCredentials()
    const { accountKey, ipKey, subnetKey } = this.loginKeys(request, credentials.username)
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

    const totp = this.database.getTotp()
    if (totp?.confirmed_at && totp.secret) {
      const passkeys = this.database.listPasskeys()
      const methods: Array<'totp' | 'recovery' | 'passkey'> = ['totp', 'recovery']
      if (passkeys.length > 0) methods.push('passkey')
      const challengeToken = randomToken()
      const createdAt = this.now()
      this.database.createChallenge({
        tokenHash: tokenDigest(challengeToken),
        kind: 'mfa',
        username: credentials.username,
        payload: JSON.stringify({}),
        createdAt: new Date(createdAt).toISOString(),
        expiresAt: new Date(createdAt + CHALLENGE_TTL_MS).toISOString(),
      })
      this.database.pruneChallenges(new Date(createdAt).toISOString())
      return {
        mfaRequired: true as const,
        challengeToken,
        methods,
        expiresAt: new Date(createdAt + CHALLENGE_TTL_MS).toISOString(),
      }
    }

    this.resetLoginLimits(request, credentials.username)
    return this.issueSession(credentials.username, 'password', request, reply)
  }

  private issueSession(
    username: string,
    method: string,
    request: FastifyRequest,
    reply: FastifyReply,
  ): IssuedSession {
    const previousToken = request.cookies[this.cookieName]
    if (previousToken) {
      this.database.revokeSession(tokenDigest(previousToken), new Date(this.now()).toISOString())
    }

    const createdAt = this.now()
    const idleTimeoutMinutes = this.idlePolicy().idleTimeoutMinutes
    const absoluteExpiresAt = createdAt + this.absoluteTimeoutMs
    const sessionToken = randomToken()
    const csrfToken = randomToken()
    const tokenHash = tokenDigest(sessionToken)
    const csrfHash = tokenDigest(csrfToken)

    this.database.createSession({
      tokenHash,
      csrfHash,
      username,
      authMethod: method,
      userAgent: sanitizeUserAgent(request.headers['user-agent']),
      createdAt: new Date(createdAt).toISOString(),
      idleExpiresAt: new Date(createdAt + idleTimeoutMinutes * 60 * 1000).toISOString(),
      absoluteExpiresAt: new Date(absoluteExpiresAt).toISOString(),
    })
    this.database.pruneSessions(username)
    this.resetLoginLimits(request, username)
    this.setCookies(reply, sessionToken, csrfToken, absoluteExpiresAt)

    return {
      user: { username },
      csrfToken,
      session: {
        idleTimeoutMinutes,
        absoluteExpiresAt: new Date(absoluteExpiresAt).toISOString(),
      },
    }
  }

  private consumeOrThrow(key: string, limit: number, windowMs = LOGIN_WINDOW_MS) {
    const rate = this.limiter.consume(key, limit, windowMs)
    if (!rate.allowed) {
      throw new AccountError('请求过于频繁，请稍后再试。', 429, rate.retryAfterSeconds)
    }
  }

  private createChallenge(kind: string, username: string, payload: Record<string, unknown>, ttlMs = CHALLENGE_TTL_MS) {
    const token = randomToken()
    const createdAt = this.now()
    this.database.createChallenge({
      tokenHash: tokenDigest(token),
      kind,
      username,
      payload: JSON.stringify(payload),
      createdAt: new Date(createdAt).toISOString(),
      expiresAt: new Date(createdAt + ttlMs).toISOString(),
    })
    this.database.pruneChallenges(new Date(createdAt).toISOString())
    return { token, tokenHash: tokenDigest(token), createdAt }
  }

  private findChallenge(token: string, kind: string, errorMessage = '验证请求已过期，请重新登录。') {
    if (typeof token !== 'string' || token.length === 0 || token.length > 256) {
      throw new AccountError(errorMessage, 401)
    }
    const tokenHash = tokenDigest(token)
    const row = this.database.findChallenge(tokenHash, kind, new Date(this.now()).toISOString())
    if (!row) throw new AccountError(errorMessage, 401)
    return { row: row as ChallengeRow, tokenHash }
  }

  private parseChallengePayload(row: ChallengeRow): Record<string, unknown> {
    try {
      const parsed = JSON.parse(row.payload) as unknown
      return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
    } catch {
      return {}
    }
  }

  private registerChallengeFailure(tokenHash: string, expiresAt: string) {
    const attempts = this.database.incrementChallengeAttempts(tokenHash)
    if (attempts >= MAX_CHALLENGE_ATTEMPTS || Date.parse(expiresAt) <= this.now()) {
      this.database.deleteChallenge(tokenHash)
    }
  }

  private assertChallengeAttempts(row: ChallengeRow) {
    if (row.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      this.database.deleteChallenge(row.token_hash)
      throw new AccountError('验证失败次数过多，请重新登录。', 429)
    }
  }

  async verifyMfa(
    input: { challengeToken: string; method: 'totp' | 'recovery'; code: string },
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const { row, tokenHash } = this.findChallenge(input.challengeToken, 'mfa')
    this.assertChallengeAttempts(row)
    this.consumeOrThrow(`mfa-ip:${request.ip}`, 20)
    this.consumeOrThrow(`mfa-account:${request.ip}:${row.username}`, 10)

    if (input.method === 'totp') {
      const totp = this.database.getTotp()
      if (!totp?.confirmed_at || !totp.secret) {
        this.registerChallengeFailure(tokenHash, row.expires_at)
        throw new AccountError('尚未启用验证器应用。', 400)
      }
      const step = verifyTotp(totp.secret, input.code, this.now(), 1)
      if (step === null) {
        this.registerChallengeFailure(tokenHash, row.expires_at)
        throw new AccountError('验证码不正确。', 401)
      }
      if (totp.last_used_step !== null && step <= totp.last_used_step) {
        this.registerChallengeFailure(tokenHash, row.expires_at)
        throw new AccountError('验证码已使用，请等待下一个验证码。', 401)
      }
      this.database.recordTotpStep(step, new Date(this.now()).toISOString())
      this.database.deleteChallenge(tokenHash)
      return this.issueSession(row.username, 'totp', request, reply)
    }

    const consumed = this.database.consumeRecoveryCode(hashRecoveryCode(input.code), new Date(this.now()).toISOString())
    if (consumed === 0) {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      throw new AccountError('恢复码无效或已使用。', 401)
    }
    this.database.deleteChallenge(tokenHash)
    return this.issueSession(row.username, 'recovery', request, reply)
  }

  private webauthnContext() {
    if (!this.config.adminOrigin) throw new AccountError('管理员认证尚未配置', 503)
    const origin = this.config.adminOrigin
    return { origin, rpId: new URL(origin).hostname }
  }

  private passkeyCredentialDescriptors() {
    return this.database.listPasskeys().map((passkey) => {
      const descriptor: { type: 'public-key'; id: string; transports?: string[] } = {
        type: 'public-key',
        id: passkey.credential_id,
      }
      const transports = passkey.transports.split(',').filter(Boolean)
      if (transports.length > 0) descriptor.transports = transports
      return descriptor
    })
  }

  startMfaPasskey(challengeToken: string, request: FastifyRequest) {
    const { row, tokenHash } = this.findChallenge(challengeToken, 'mfa')
    this.assertChallengeAttempts(row)
    this.consumeOrThrow(`mfa-passkey:${request.ip}`, 20)
    const passkeys = this.database.listPasskeys()
    if (passkeys.length === 0) throw new AccountError('尚未注册通行密钥。', 400)
    const { origin, rpId } = this.webauthnContext()
    const challenge = toBase64Url(randomBytes(32))
    const challengeTokenId = this.createChallenge('webauthn-mfa', row.username, {
      challenge,
      mfaTokenHash: tokenHash,
    })
    return {
      challengeId: challengeTokenId.token,
      publicKey: {
        challenge,
        rpId,
        timeout: 60_000,
        userVerification: 'preferred',
        allowCredentials: this.passkeyCredentialDescriptors(),
      },
      origin,
    }
  }

  verifyMfaPasskey(
    input: { challengeToken: string; challengeId: string; credential: WebAuthnAssertionResponse },
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const { row: mfaRow, tokenHash: mfaTokenHash } = this.findChallenge(input.challengeToken, 'mfa')
    this.assertChallengeAttempts(mfaRow)
    this.consumeOrThrow(`mfa-passkey-verify:${request.ip}`, 20)
    const { row: webRow, tokenHash: webTokenHash } = this.findChallenge(
      input.challengeId,
      'webauthn-mfa',
      '通行密钥验证请求已过期，请重试。',
    )
    this.assertChallengeAttempts(webRow)
    const payload = this.parseChallengePayload(webRow)
    if (
      webRow.username !== mfaRow.username
      || typeof payload.challenge !== 'string'
      || typeof payload.mfaTokenHash !== 'string'
      || payload.mfaTokenHash !== mfaTokenHash
    ) {
      this.registerChallengeFailure(webTokenHash, webRow.expires_at)
      throw new AccountError('通行密钥验证请求无效。', 401)
    }
    const rawId = input.credential?.rawId || input.credential?.id || ''
    const passkey = typeof rawId === 'string' ? this.database.getPasskeyByCredential(rawId) : undefined
    if (!passkey) {
      this.registerChallengeFailure(webTokenHash, webRow.expires_at)
      this.registerChallengeFailure(mfaTokenHash, mfaRow.expires_at)
      throw new AccountError('该通行密钥未在此控制台注册。', 401)
    }
    const { origin, rpId } = this.webauthnContext()
    try {
      const verified = verifyAssertion(input.credential, {
        challenge: payload.challenge,
        origin,
        rpId,
        publicKey: passkey.public_key,
        algorithm: passkey.algorithm,
      })
      if (verified.credentialId !== passkey.credential_id) {
        throw new WebAuthnError('通行密钥标识不匹配。')
      }
      if (passkey.sign_count > 0 && verified.signCount > 0 && verified.signCount <= passkey.sign_count) {
        throw new WebAuthnError('通行密钥计数器异常，可能已被复制。')
      }
      this.database.touchPasskey(
        passkey.id,
        verified.signCount > 0 ? verified.signCount : passkey.sign_count,
        new Date(this.now()).toISOString(),
      )
    } catch (error) {
      this.registerChallengeFailure(webTokenHash, webRow.expires_at)
      this.registerChallengeFailure(mfaTokenHash, mfaRow.expires_at)
      if (error instanceof WebAuthnError) throw error
      throw new AccountError('通行密钥验证失败。', 401)
    }
    this.database.deleteChallenge(webTokenHash)
    this.database.deleteChallenge(mfaTokenHash)
    return this.issueSession(mfaRow.username, 'passkey', request, reply)
  }

  startPasskeyLogin(request: FastifyRequest) {
    this.consumeOrThrow(`passkey-login-options:${request.ip}`, 30)
    const passkeys = this.database.listPasskeys()
    if (passkeys.length === 0) throw new AccountError('尚未注册通行密钥，请先使用密码登录后在账户页添加。', 400)
    const { origin, rpId } = this.webauthnContext()
    const challenge = toBase64Url(randomBytes(32))
    const created = this.createChallenge('webauthn-login', '*', { challenge })
    return {
      challengeId: created.token,
      publicKey: {
        challenge,
        rpId,
        timeout: 60_000,
        userVerification: 'preferred',
        allowCredentials: this.passkeyCredentialDescriptors(),
      },
      origin,
    }
  }

  verifyPasskeyLogin(
    input: { challengeId: string; credential: WebAuthnAssertionResponse },
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    this.consumeOrThrow(`passkey-login-verify:${request.ip}`, 30)
    const { row, tokenHash } = this.findChallenge(
      input.challengeId,
      'webauthn-login',
      '通行密钥登录请求已过期，请重试。',
    )
    this.assertChallengeAttempts(row)
    const payload = this.parseChallengePayload(row)
    const rawId = input.credential?.rawId || input.credential?.id || ''
    const passkey = typeof rawId === 'string' ? this.database.getPasskeyByCredential(rawId) : undefined
    if (!passkey || typeof payload.challenge !== 'string') {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      throw new AccountError('通行密钥验证失败。', 401)
    }
    const { origin, rpId } = this.webauthnContext()
    try {
      const verified = verifyAssertion(input.credential, {
        challenge: payload.challenge,
        origin,
        rpId,
        publicKey: passkey.public_key,
        algorithm: passkey.algorithm,
      })
      if (verified.credentialId !== passkey.credential_id) {
        throw new WebAuthnError('通行密钥标识不匹配。')
      }
      if (passkey.sign_count > 0 && verified.signCount > 0 && verified.signCount <= passkey.sign_count) {
        throw new WebAuthnError('通行密钥计数器异常，可能已被复制。')
      }
      this.database.touchPasskey(
        passkey.id,
        verified.signCount > 0 ? verified.signCount : passkey.sign_count,
        new Date(this.now()).toISOString(),
      )
    } catch (error) {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      if (error instanceof WebAuthnError) throw error
      throw new AccountError('通行密钥验证失败。', 401)
    }
    this.database.deleteChallenge(tokenHash)
    const credentials = this.currentCredentials()
    return this.issueSession(credentials.username, 'passkey', request, reply)
  }

  listPasskeys(): AdminPasskeySummary[] {
    return this.database.listPasskeys().map((passkey) => ({
      id: passkey.id,
      label: passkey.label,
      transports: passkey.transports.split(',').filter(Boolean),
      createdAt: passkey.created_at,
      lastUsedAt: passkey.last_used_at,
    }))
  }

  startPasskeyRegistration(identity: AdminIdentity) {
    this.consumeOrThrow(`passkey-register:${identity.username}:${identity.id}`, 20, 15 * 60 * 1000)
    const { origin, rpId } = this.webauthnContext()
    const challenge = toBase64Url(randomBytes(32))
    const created = this.createChallenge('webauthn-register', identity.username, { challenge })
    const userId = toBase64Url(createHash('sha256').update(identity.username).digest().subarray(0, 16))
    return {
      challengeId: created.token,
      publicKey: {
        rp: { name: 'Northframe Admin', id: rpId },
        user: { id: userId, name: identity.username, displayName: identity.username },
        challenge,
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
          { type: 'public-key', alg: -8 },
        ],
        timeout: 60_000,
        attestation: 'none',
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred',
        },
        excludeCredentials: this.passkeyCredentialDescriptors(),
      },
      origin,
    }
  }

  finishPasskeyRegistration(
    identity: AdminIdentity,
    input: { challengeId: string; label?: string; response: WebAuthnRegistrationResponse },
  ) {
    const { row, tokenHash } = this.findChallenge(
      input.challengeId,
      'webauthn-register',
      '通行密钥注册请求已过期，请重试。',
    )
    this.assertChallengeAttempts(row)
    if (row.username !== identity.username) {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      throw new AccountError('通行密钥注册请求无效。', 401)
    }
    const payload = this.parseChallengePayload(row)
    if (typeof payload.challenge !== 'string') {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      throw new AccountError('通行密钥注册请求无效。', 401)
    }
    const { origin, rpId } = this.webauthnContext()
    let registration: ReturnType<typeof verifyRegistration>
    try {
      registration = verifyRegistration(input.response, { challenge: payload.challenge, origin, rpId })
    } catch (error) {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      if (error instanceof WebAuthnError) throw error
      throw new AccountError('通行密钥注册失败。', 400)
    }
    if (this.database.getPasskeyByCredential(registration.credentialId)) {
      this.registerChallengeFailure(tokenHash, row.expires_at)
      throw new AccountError('该通行密钥已经注册。', 409)
    }
    const existing = this.database.listPasskeys().length
    const rawLabel = (input.label ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60)
    const label = rawLabel || `通行密钥 ${existing + 1}`
    const createdAt = new Date(this.now()).toISOString()
    const id = this.database.addPasskey({
      credentialId: registration.credentialId,
      publicKey: registration.publicKey,
      algorithm: registration.algorithm,
      signCount: registration.signCount,
      transports: registration.transports,
      label,
      createdAt,
    })
    this.database.deleteChallenge(tokenHash)
    return {
      passkey: {
        id,
        label,
        transports: registration.transports.split(',').filter(Boolean),
        createdAt,
        lastUsedAt: null,
      } satisfies AdminPasskeySummary,
    }
  }

  deletePasskey(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) throw new AccountError('无效的通行密钥 ID。')
    const deleted = this.database.deletePasskey(id)
    if (deleted === 0) throw new AccountError('通行密钥不存在。', 404)
    this.database.clearChallenges()
    return { deleted: true }
  }

  startTotpSetup(identity: AdminIdentity) {
    this.consumeOrThrow(`totp-setup:${identity.username}:${identity.id}`, 10, 15 * 60 * 1000)
    const existing = this.database.getTotp()
    if (existing?.confirmed_at) {
      throw new AccountError('验证器应用已启用；如需更换设备，请先关闭二次验证。', 409)
    }
    const secret = generateTotpSecret()
    const updatedAt = new Date(this.now()).toISOString()
    this.database.setTotpPending(secret, updatedAt)
    const issuer = 'Northframe'
    return {
      secret,
      account: identity.username,
      issuer,
      otpauthUri: otpauthUri({ issuer, account: identity.username, secret }),
    }
  }

  enableTotp(identity: AdminIdentity, code: string) {
    this.consumeOrThrow(`totp-enable:${identity.username}:${identity.id}`, 10, 15 * 60 * 1000)
    const totp = this.database.getTotp()
    if (totp?.confirmed_at) throw new AccountError('验证器应用已启用。', 409)
    if (!totp?.pending_secret) throw new AccountError('请先开始设置验证器应用。', 409)
    const step = verifyTotp(totp.pending_secret, code, this.now(), 1)
    if (step === null) throw new AccountError('验证码不正确，请检查设备时间后重试。', 400)
    const updatedAt = new Date(this.now()).toISOString()
    const changed = this.database.confirmTotp(updatedAt, step, updatedAt)
    if (changed === 0) throw new AccountError('验证器设置状态已变化，请重试。', 409)
    const recoveryCodes = generateRecoveryCodes()
    this.database.replaceRecoveryCodes(recoveryCodes.map(hashRecoveryCode), updatedAt)
    this.database.clearChallenges()
    return { enabled: true as const, recoveryCodes }
  }

  async disableTotp(identity: AdminIdentity, currentPassword: string) {
    const credentials = this.currentCredentials()
    if (!(await verifyPassword(currentPassword, credentials.passwordHash))) {
      throw new AccountError('当前密码不正确。', 401)
    }
    this.database.deleteTotp()
    this.database.replaceRecoveryCodes([], new Date(this.now()).toISOString())
    this.database.clearChallenges()
    return { enabled: false as const, passkeysRemaining: this.database.listPasskeys().length }
  }

  async regenerateRecoveryCodes(identity: AdminIdentity, currentPassword: string) {
    const credentials = this.currentCredentials()
    if (!(await verifyPassword(currentPassword, credentials.passwordHash))) {
      throw new AccountError('当前密码不正确。', 401)
    }
    const totp = this.database.getTotp()
    if (!totp?.confirmed_at) throw new AccountError('请先启用验证器应用。', 409)
    const recoveryCodes = generateRecoveryCodes()
    this.database.replaceRecoveryCodes(
      recoveryCodes.map(hashRecoveryCode),
      new Date(this.now()).toISOString(),
    )
    return { recoveryCodes }
  }

  updateSessionPolicy(input: { idleTimeoutMinutes: number | null }) {
    if (input.idleTimeoutMinutes === null) {
      this.database.deleteMetadata(IDLE_POLICY_KEY)
    } else {
      const minutes = input.idleTimeoutMinutes
      if (!Number.isInteger(minutes) || minutes < MIN_IDLE_MINUTES || minutes > this.maxIdleTimeoutMinutes()) {
        throw new AccountError(`空闲超时需为 ${MIN_IDLE_MINUTES}–${this.maxIdleTimeoutMinutes()} 分钟。`)
      }
      this.database.setMetadata(IDLE_POLICY_KEY, String(minutes))
    }
    return this.idlePolicy()
  }

  listSessions(identity: AdminIdentity): { sessions: AdminSessionSummary[]; policy: SessionPolicy } {
    const now = this.now()
    const nowIso = new Date(now).toISOString()
    const absoluteMs = this.absoluteTimeoutMs
    const idleMs = this.effectiveIdleTimeoutMs()
    const sessions = this.database
      .listSessions(identity.username, nowIso)
      .map((row) => {
        const created = Date.parse(row.created_at)
        const lastSeen = Date.parse(row.last_seen_at)
        const absolute = new Date(Math.min(Date.parse(row.absolute_expires_at), created + absoluteMs)).toISOString()
        const idle = new Date(Math.min(Date.parse(row.idle_expires_at), lastSeen + idleMs, Date.parse(absolute))).toISOString()
        return {
          id: row.id,
          authMethod: row.auth_method,
          userAgent: row.user_agent,
          createdAt: row.created_at,
          lastSeenAt: row.last_seen_at,
          idleExpiresAt: idle,
          absoluteExpiresAt: absolute,
          current: row.id === identity.id,
        }
      })
      .filter((session) => Date.parse(session.idleExpiresAt) > now && Date.parse(session.absoluteExpiresAt) > now)
    return { sessions, policy: this.idlePolicy() }
  }

  revokeSession(identity: AdminIdentity, id: number, reply: FastifyReply) {
    if (!Number.isSafeInteger(id) || id < 1) throw new AccountError('无效的会话 ID。')
    const revoked = this.database.revokeSessionById(id, identity.username, new Date(this.now()).toISOString())
    if (revoked === 0) throw new AccountError('会话不存在或已失效。', 404)
    const current = id === identity.id
    if (current) this.clearCookies(reply)
    return { revoked: 1, current }
  }

  revokeOtherSessions(identity: AdminIdentity) {
    const revoked = this.database.revokeOtherSessions(
      identity.username,
      identity.tokenHash,
      new Date(this.now()).toISOString(),
    )
    return { revoked }
  }

  async oidcStart(request: FastifyRequest, reply: FastifyReply) {
    if (!this.config.oidc.enabled) throw new OidcError('Not found', 404)
    if (!this.config.admin.configured) throw new AccountError('管理员认证尚未配置', 503)
    this.consumeOrThrow(`oidc-start:${request.ip}`, 30)
    const authorization = await this.oidc.authorizationRequest(this.config.oidc.redirectUri)
    const cookieToken = randomToken()
    const createdAt = this.now()
    this.database.createChallenge({
      tokenHash: tokenDigest(cookieToken),
      kind: 'oidc',
      username: '*',
      payload: JSON.stringify({
        state: authorization.state,
        nonce: authorization.nonce,
        codeVerifier: authorization.codeVerifier,
      }),
      createdAt: new Date(createdAt).toISOString(),
      expiresAt: new Date(createdAt + OIDC_STATE_TTL_MS).toISOString(),
    })
    this.database.pruneChallenges(new Date(createdAt).toISOString())
    reply.setCookie(this.oidcCookieName, cookieToken, {
      path: '/',
      secure: this.config.secureCookies,
      sameSite: 'lax',
      httpOnly: true,
      maxAge: Math.floor(OIDC_STATE_TTL_MS / 1000),
    })
    return { url: authorization.url }
  }

  async oidcCallback(
    query: { code?: string; state?: string; error?: string },
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    if (!this.config.oidc.enabled) throw new OidcError('Not found', 404)
    this.clearOidcCookie(reply)
    if (query.error) throw new OidcError('OIDC 登录已取消。', 401)
    if (typeof query.code !== 'string' || typeof query.state !== 'string' || !query.code || !query.state) {
      throw new OidcError('OIDC 回调缺少必要参数。', 400)
    }
    const cookieToken = request.cookies[this.oidcCookieName]
    if (!cookieToken || cookieToken.length > 256) throw new OidcError('OIDC 登录状态已过期，请重新开始。', 400)
    const tokenHash = tokenDigest(cookieToken)
    const row = this.database.findChallenge(tokenHash, 'oidc', new Date(this.now()).toISOString())
    if (!row) throw new OidcError('OIDC 登录状态已过期，请重新开始。', 400)
    this.database.deleteChallenge(tokenHash)
    const payload = this.parseChallengePayload(row as ChallengeRow)
    if (
      typeof payload.state !== 'string'
      || typeof payload.nonce !== 'string'
      || typeof payload.codeVerifier !== 'string'
      || !timingSafeStringEqual(payload.state, query.state)
    ) {
      throw new OidcError('OIDC state 校验失败，请重新开始。', 400)
    }
    this.consumeOrThrow(`oidc-callback:${request.ip}`, 30)
    const claims = await this.oidc.exchangeCode({
      code: query.code,
      redirectUri: this.config.oidc.redirectUri,
      expectedNonce: payload.nonce,
      codeVerifier: payload.codeVerifier,
    })
    const credentials = this.currentCredentials()
    const issued = this.issueSession(credentials.username, 'oidc', request, reply)
    return { ...issued, claims }
  }

  async authenticate(request: FastifyRequest): Promise<AdminIdentity | null> {
    if (!this.config.admin.configured) return null
    const sessionToken = request.cookies[this.cookieName]
    if (!sessionToken || sessionToken.length > 128) return null

    const tokenHash = tokenDigest(sessionToken)
    const now = this.now()
    const row = this.database.findSession(tokenHash, new Date(now).toISOString())
    if (!row) return null

    const created = Date.parse(row.created_at)
    const absoluteExpiry = Math.min(Date.parse(row.absolute_expires_at), created + this.absoluteTimeoutMs)
    const idleExpiry = Math.min(
      Date.parse(row.idle_expires_at),
      Date.parse(row.last_seen_at) + this.effectiveIdleTimeoutMs(),
      absoluteExpiry,
    )
    if (now >= absoluteExpiry || now >= idleExpiry) return null

    const csrfToken = request.cookies[this.csrfCookieName] ?? null
    const csrfMatches = csrfToken !== null && digestsEqual(tokenDigest(csrfToken), row.csrf_hash)
    const lastSeenAt = Date.parse(row.last_seen_at)
    let idleExpiresAt = new Date(idleExpiry).toISOString()
    if (now - lastSeenAt >= TOUCH_INTERVAL_MS) {
      const nextIdleExpiry = Math.min(now + this.effectiveIdleTimeoutMs(), absoluteExpiry)
      this.database.touchSession(row.id, new Date(now).toISOString(), new Date(nextIdleExpiry).toISOString())
      idleExpiresAt = new Date(nextIdleExpiry).toISOString()
    }

    return {
      id: row.id,
      username: row.username,
      tokenHash,
      csrfHash: row.csrf_hash,
      csrfToken: csrfMatches ? csrfToken : null,
      authMethod: row.auth_method,
      userAgent: row.user_agent,
      idleExpiresAt,
      absoluteExpiresAt: new Date(absoluteExpiry).toISOString(),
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
      session: {
        idleTimeoutMinutes: this.idlePolicy().idleTimeoutMinutes,
        absoluteExpiresAt: identity.absoluteExpiresAt,
      },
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

  private clearOidcCookie(reply: FastifyReply) {
    reply.clearCookie(this.oidcCookieName, {
      path: '/',
      secure: this.config.secureCookies,
      sameSite: 'lax',
      httpOnly: true,
    })
  }
}
