import { createHash, createPublicKey, timingSafeEqual, verify as cryptoVerify } from 'node:crypto'
import type { AppConfig } from './config'
import { randomToken } from './password'

export class OidcError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'OidcError'
  }
}

interface OidcMetadata {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

interface OidcDiscovery {
  metadata: OidcMetadata
  expiresAt: number
}

export interface OidcClaims {
  sub: string
  email: string | null
  name: string | null
  groups: string[]
}

export interface OidcAuthorizationRequest {
  url: string
  state: string
  nonce: string
  codeVerifier: string
}

type OidcConfig = AppConfig['oidc']

const METADATA_TTL_MS = 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 8000

function b64urlDecode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new OidcError('OIDC 返回的令牌格式无效。', 502)
  return Buffer.from(value, 'base64url')
}

function safeUrl(value: unknown, label: string) {
  if (typeof value !== 'string' || !value) throw new OidcError(`OIDC 提供方缺少 ${label}。`, 502)
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new OidcError(`OIDC 提供方的 ${label} 无效。`, 502)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new OidcError(`OIDC 提供方的 ${label} 无效。`, 502)
  return url.toString()
}

export class OidcService {
  constructor(
    private readonly config: OidcConfig,
    private readonly production: boolean,
    private readonly now: () => number = Date.now,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private discovery: OidcDiscovery | null = null

  private async fetchJson(url: string, init?: RequestInit) {
    let response: Response
    try {
      response = await this.fetcher(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          accept: 'application/json',
          ...(init?.headers ?? {}),
        },
      })
    } catch {
      throw new OidcError('无法连接 OIDC 提供方。', 502)
    }
    if (!response.ok) {
      throw new OidcError(`OIDC 提供方返回 ${response.status}。`, 502)
    }
    try {
      return await response.json() as unknown
    } catch {
      throw new OidcError('OIDC 提供方返回了无效 JSON。', 502)
    }
  }

  async metadata(): Promise<OidcMetadata> {
    if (this.discovery && this.discovery.expiresAt > this.now()) return this.discovery.metadata
    const issuer = this.config.issuer.replace(/\/+$/, '')
    const discovered = await this.fetchJson(`${issuer}/.well-known/openid-configuration`)
    if (typeof discovered !== 'object' || discovered === null) throw new OidcError('OIDC 发现文档无效。', 502)
    const record = discovered as Record<string, unknown>
    const normalizedIssuer = issuer.replace(/\/+$/, '')
    const metadataIssuer = typeof record.issuer === 'string' ? record.issuer.replace(/\/+$/, '') : ''
    if (metadataIssuer !== normalizedIssuer) throw new OidcError('OIDC 发现文档的 issuer 不匹配。', 502)
    const metadata: OidcMetadata = {
      issuer: typeof record.issuer === 'string' ? record.issuer : normalizedIssuer,
      authorization_endpoint: safeUrl(record.authorization_endpoint, 'authorization_endpoint'),
      token_endpoint: safeUrl(record.token_endpoint, 'token_endpoint'),
      jwks_uri: safeUrl(record.jwks_uri, 'jwks_uri'),
    }
    if (this.production) {
      for (const endpoint of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]) {
        if (!endpoint.startsWith('https://')) throw new OidcError('生产环境 OIDC 端点必须使用 HTTPS。', 502)
      }
    }
    this.discovery = { metadata, expiresAt: this.now() + METADATA_TTL_MS }
    return metadata
  }

  async authorizationRequest(redirectUri: string): Promise<OidcAuthorizationRequest> {
    if (!this.config.enabled) throw new OidcError('SSO 未启用。', 404)
    const metadata = await this.metadata()
    const state = randomToken()
    const nonce = randomToken()
    const codeVerifier = randomToken()
    const challenge = createHash('sha256').update(codeVerifier).digest('base64url')
    const url = new URL(metadata.authorization_endpoint)
    url.searchParams.set('client_id', this.config.clientId)
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', this.config.scopes)
    url.searchParams.set('state', state)
    url.searchParams.set('nonce', nonce)
    url.searchParams.set('code_challenge', challenge)
    url.searchParams.set('code_challenge_method', 'S256')
    return { url: url.toString(), state, nonce, codeVerifier }
  }

  private async verifyIdToken(
    idToken: string,
    metadata: OidcMetadata,
    expectedNonce: string,
  ): Promise<Record<string, unknown>> {
    const parts = idToken.split('.')
    if (parts.length !== 3) throw new OidcError('OIDC ID Token 格式无效。', 502)
    const [headerPart, payloadPart, signaturePart] = parts as [string, string, string]
    let header: Record<string, unknown>
    let payload: Record<string, unknown>
    try {
      header = JSON.parse(b64urlDecode(headerPart).toString('utf8')) as Record<string, unknown>
      payload = JSON.parse(b64urlDecode(payloadPart).toString('utf8')) as Record<string, unknown>
    } catch {
      throw new OidcError('OIDC ID Token 无法解析。', 502)
    }
    const algorithm = header.alg
    if (algorithm !== 'RS256' && algorithm !== 'ES256' && algorithm !== 'EdDSA') {
      throw new OidcError('OIDC ID Token 算法不受支持。', 502)
    }
    const jwks = await this.fetchJson(metadata.jwks_uri)
    const keys = typeof jwks === 'object' && jwks !== null && Array.isArray((jwks as { keys?: unknown }).keys)
      ? (jwks as { keys: Array<Record<string, unknown>> }).keys
      : []
    if (keys.length === 0) throw new OidcError('OIDC JWKS 为空。', 502)
    const kid = typeof header.kid === 'string' ? header.kid : undefined
    const candidates = kid ? keys.filter((key) => key.kid === kid) : keys
    if (candidates.length === 0) throw new OidcError('OIDC 签名密钥不存在。', 502)
    const signingInput = Buffer.from(`${headerPart}.${payloadPart}`)
    const signature = b64urlDecode(signaturePart)
    let verified = false
    for (const jwk of candidates) {
      try {
        const key = createPublicKey({ key: jwk as never, format: 'jwk' })
        if (algorithm === 'ES256') {
          verified = cryptoVerify('sha256', signingInput, { key, dsaEncoding: 'ieee-p1363' }, signature)
        } else if (algorithm === 'RS256') {
          verified = cryptoVerify('sha256', signingInput, key, signature)
        } else {
          verified = cryptoVerify(null, signingInput, key, signature)
        }
        if (verified) break
      } catch {
        verified = false
      }
    }
    if (!verified) throw new OidcError('OIDC ID Token 签名验证失败。', 502)

    const nowSeconds = Math.floor(this.now() / 1000)
    const skewSeconds = 60
    if (
      typeof payload.iss !== 'string'
      || payload.iss.replace(/\/+$/, '') !== metadata.issuer.replace(/\/+$/, '')
    ) {
      throw new OidcError('OIDC issuer 不匹配。', 502)
    }
    const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
    if (!audience.includes(this.config.clientId)) throw new OidcError('OIDC audience 不匹配。', 502)
    if (typeof payload.exp !== 'number' || payload.exp + skewSeconds <= nowSeconds) {
      throw new OidcError('OIDC ID Token 已过期。', 502)
    }
    if (typeof payload.iat === 'number' && payload.iat - skewSeconds > nowSeconds) {
      throw new OidcError('OIDC ID Token 签发时间无效。', 502)
    }
    if (
      typeof payload.nonce !== 'string'
      || payload.nonce.length !== expectedNonce.length
      || !timingSafeEqual(Buffer.from(payload.nonce), Buffer.from(expectedNonce))
    ) {
      throw new OidcError('OIDC nonce 不匹配。', 502)
    }
    return payload
  }

  async exchangeCode(input: {
    code: string
    redirectUri: string
    expectedNonce: string
    codeVerifier: string
  }): Promise<OidcClaims> {
    if (!this.config.enabled) throw new OidcError('SSO 未启用。', 404)
    const metadata = await this.metadata()
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: input.redirectUri,
      code_verifier: input.codeVerifier,
    })
    const headers: Record<string, string> = {
      'content-type': 'application/x-www-form-urlencoded',
    }
    if (this.config.clientSecret) {
      body.set('client_id', this.config.clientId)
      const credentials = Buffer.from(
        `${encodeURIComponent(this.config.clientId)}:${encodeURIComponent(this.config.clientSecret)}`,
      ).toString('base64')
      headers.authorization = `Basic ${credentials}`
    } else {
      body.set('client_id', this.config.clientId)
    }
    const tokenResponse = await this.fetchJson(metadata.token_endpoint, {
      method: 'POST',
      headers,
      body: body.toString(),
    })
    if (typeof tokenResponse !== 'object' || tokenResponse === null) {
      throw new OidcError('OIDC token 响应无效。', 502)
    }
    const idToken = (tokenResponse as Record<string, unknown>).id_token
    if (typeof idToken !== 'string') throw new OidcError('OIDC token 响应缺少 id_token。', 502)
    const claims = await this.verifyIdToken(idToken, metadata, input.expectedNonce)
    if (typeof claims.sub !== 'string' || claims.sub.length === 0 || claims.sub.length > 255) {
      throw new OidcError('OIDC 用户标识缺失。', 401)
    }
    if (claims.email_verified !== undefined && claims.email_verified !== true) {
      throw new OidcError('OIDC 邮箱尚未验证。', 403)
    }
    const emailVerified = claims.email_verified === true
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : null
    const name = typeof claims.name === 'string' ? claims.name.trim().slice(0, 120) : null
    const groupsValue = claims[this.config.groupsClaim]
    const groups = (Array.isArray(groupsValue) ? groupsValue : typeof groupsValue === 'string' ? [groupsValue] : [])
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
    const emailAllowed = email !== null && this.config.allowedEmails.includes(email)
    if (emailAllowed && !emailVerified) throw new OidcError('OIDC 邮箱尚未验证。', 403)
    const groupAllowed = groups.some((group) => this.config.allowedGroups.includes(group))
    if (!emailAllowed && !groupAllowed) throw new OidcError('该 SSO 账户未被允许访问控制台。', 403)
    return { sub: claims.sub, email, name, groups }
  }
}
