import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { AppConfig } from './config'

export const MCP_GRANTABLE_SCOPES = [
  'public:read',
  'drafts:read',
  'drafts:write',
  'media:read',
  'publish:run',
  'release:rollback',
] as const
export type McpScope = (typeof MCP_GRANTABLE_SCOPES)[number]

export const MCP_DEFAULT_EXPIRY_DAYS = 30
export const MCP_MAX_EXPIRY_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000
const TOKEN_PATTERN = /^nfmcp_([A-Za-z0-9_-]{16})_([A-Za-z0-9_-]{43})$/

export class McpTokenError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'McpTokenError'
  }
}

export interface McpTokenSummary {
  id: number
  tokenId: string
  label: string
  scopes: McpScope[]
  createdBy: string
  createdAt: string
  expiresAt: string
  lastUsedAt: string | null
  revokedAt: string | null
  expired: boolean
}

export interface CreatedMcpToken {
  /** Full bearer token; displayed once and never stored in plaintext. */
  secret: string
  token: McpTokenSummary
}

export interface McpTokenContext {
  id: number
  tokenId: string
  label: string
  scopes: McpScope[]
  createdAt: string
  expiresAt: string
}

interface DatabaseLike {
  createMcpToken(input: {
    tokenId: string
    tokenHash: string
    label: string
    scopes: string
    createdBy: string
    createdAt: string
    expiresAt: string
  }): number
  listMcpTokens(): Array<{
    id: number
    token_id: string
    label: string
    scopes: string
    created_by: string
    created_at: string
    expires_at: string
    last_used_at: string | null
    revoked_at: string | null
  }>
  findMcpToken(tokenId: string): {
    id: number
    token_id: string
    token_hash: string
    label: string
    scopes: string
    created_by: string
    created_at: string
    expires_at: string
    last_used_at: string | null
    revoked_at: string | null
  } | undefined
  revokeMcpToken(id: number, revokedAt: string): number
  touchMcpToken(id: number, lastUsedAt: string): void
}

function normalizeLabel(raw: unknown) {
  if (typeof raw !== 'string') throw new McpTokenError('MCP 凭证名称必须是字符串。')
  const label = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (!label || label.length > 80) throw new McpTokenError('MCP 凭证名称需为 1–80 个字符。')
  return label
}

export function normalizeMcpScopes(raw: unknown): McpScope[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MCP_GRANTABLE_SCOPES.length) {
    throw new McpTokenError('至少选择一个有效的 MCP 作用域。')
  }
  const scopes: McpScope[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    if (typeof value !== 'string' || !(MCP_GRANTABLE_SCOPES as readonly string[]).includes(value)) {
      throw new McpTokenError('包含未知或不允许的 MCP 作用域。')
    }
    if (seen.has(value)) throw new McpTokenError('MCP 作用域不能重复。')
    seen.add(value)
    scopes.push(value as McpScope)
  }
  return scopes
}

export function normalizeMcpExpiryDays(raw: unknown) {
  if (raw === undefined || raw === null) return MCP_DEFAULT_EXPIRY_DAYS
  if (!Number.isSafeInteger(raw) || (raw as number) < 1 || (raw as number) > MCP_MAX_EXPIRY_DAYS) {
    throw new McpTokenError(`有效期必须是 1–${MCP_MAX_EXPIRY_DAYS} 天的整数。`)
  }
  return raw as number
}

function parseScopes(raw: string): McpScope[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed)
      ? parsed.filter((value): value is McpScope => (
        typeof value === 'string' && (MCP_GRANTABLE_SCOPES as readonly string[]).includes(value)
      ))
      : []
  } catch {
    return []
  }
}

export function generateMcpTokenMaterial() {
  // 256-bit secret + non-secret lookup id. The prefix identifies the token type.
  const tokenId = randomBytes(12).toString('base64url')
  const secretPart = randomBytes(32).toString('base64url')
  return { tokenId, secretPart, token: `nfmcp_${tokenId}_${secretPart}` }
}

export function parseMcpToken(raw: string | undefined | null) {
  if (typeof raw !== 'string') return null
  const match = TOKEN_PATTERN.exec(raw)
  if (!match) return null
  return { tokenId: match[1]!, secretPart: match[2]! }
}

export function hashMcpTokenSecret(secretPart: string, pepper: string) {
  return createHmac('sha256', pepper).update(secretPart, 'utf8').digest('hex')
}

export class McpTokenService {
  constructor(
    private readonly config: Pick<AppConfig, 'mcpTokenPepper'>,
    private readonly database: DatabaseLike,
    private readonly now: () => number = Date.now,
  ) {}

  get tokenPepperConfigured() {
    return Boolean(this.config.mcpTokenPepper)
  }

  private requirePepper() {
    const pepper = this.config.mcpTokenPepper
    if (!pepper || pepper.length < 32) {
      throw new McpTokenError('MCP 凭证哈希密钥尚未配置（NORTHFRAME_MCP_TOKEN_PEPPER）。', 503)
    }
    return pepper
  }

  private summary(row: {
    id: number
    token_id: string
    label: string
    scopes: string
    created_by: string
    created_at: string
    expires_at: string
    last_used_at: string | null
    revoked_at: string | null
  }): McpTokenSummary {
    return {
      id: row.id,
      tokenId: row.token_id,
      label: row.label,
      scopes: parseScopes(row.scopes),
      createdBy: row.created_by,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
      expired: Date.parse(row.expires_at) <= this.now(),
    }
  }

  list(): McpTokenSummary[] {
    return this.database.listMcpTokens().map((row) => this.summary(row))
  }

  create(input: { label: unknown; scopes: unknown; expiresInDays?: unknown }, createdBy: string): CreatedMcpToken {
    const pepper = this.requirePepper()
    const label = normalizeLabel(input.label)
    const scopes = normalizeMcpScopes(input.scopes)
    const days = normalizeMcpExpiryDays(input.expiresInDays)
    const nowMs = this.now()
    const material = generateMcpTokenMaterial()
    const createdAt = new Date(nowMs).toISOString()
    const expiresAt = new Date(nowMs + days * DAY_MS).toISOString()
    const id = this.database.createMcpToken({
      tokenId: material.tokenId,
      tokenHash: hashMcpTokenSecret(material.secretPart, pepper),
      label,
      scopes: JSON.stringify(scopes),
      createdBy,
      createdAt,
      expiresAt,
    })
    return {
      secret: material.token,
      token: {
        id,
        tokenId: material.tokenId,
        label,
        scopes,
        createdBy,
        createdAt,
        expiresAt,
        lastUsedAt: null,
        revokedAt: null,
        expired: false,
      },
    }
  }

  revoke(id: number): boolean {
    if (!Number.isSafeInteger(id) || id < 1) throw new McpTokenError('无效的 MCP 凭证 ID。')
    return this.database.revokeMcpToken(id, new Date(this.now()).toISOString()) > 0
  }

  /** Validate a bearer token; expired/revoked/unknown tokens fail closed. */
  authenticate(rawToken: string | undefined | null): McpTokenContext | null {
    const pepper = this.config.mcpTokenPepper
    if (!pepper || pepper.length < 32) return null
    const parsed = parseMcpToken(rawToken)
    if (!parsed) return null
    const row = this.database.findMcpToken(parsed.tokenId)
    if (!row || !/^[a-f0-9]{64}$/.test(row.token_hash)) return null
    const actual = hashMcpTokenSecret(parsed.secretPart, pepper)
    const matches = timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(row.token_hash, 'hex'))
    if (!matches || row.revoked_at) return null
    const nowMs = this.now()
    if (Date.parse(row.expires_at) <= nowMs) return null
    this.database.touchMcpToken(row.id, new Date(nowMs).toISOString())
    return {
      id: row.id,
      tokenId: row.token_id,
      label: row.label,
      scopes: parseScopes(row.scopes),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }
  }
}
