import type { SiteSettings } from '@northframe/content/site'
import { encodeArticleSaveBody } from './article-save-body'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface AdminUser {
  username: string
}

export interface SessionInfo {
  idleTimeoutMinutes: number
  absoluteExpiresAt: string
}

export interface SessionState {
  configured: boolean
  authenticated: boolean
  user?: AdminUser
  csrfToken?: string
  session?: SessionInfo
}

export interface AuthConfig {
  configured: boolean
  oidc: { enabled: boolean; label: string }
  passkeyLoginAvailable: boolean
}

export type MfaMethod = 'totp' | 'recovery' | 'passkey'

export interface MfaChallenge {
  mfaRequired: true
  challengeToken: string
  methods: MfaMethod[]
  expiresAt: string
}

export interface CompletedLogin {
  user: AdminUser
  csrfToken: string
  session: SessionInfo
}

export type LoginResponse = MfaChallenge | CompletedLogin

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

export interface AdminPasskey {
  id: number
  label: string
  transports: string[]
  createdAt: string
  lastUsedAt: string | null
}

export interface AdminSession {
  id: number
  authMethod: string
  userAgent: string
  createdAt: string
  lastSeenAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  current: boolean
}

export interface PasskeyCreationOptions {
  rp: { name: string; id: string }
  user: { id: string; name: string; displayName: string }
  challenge: string
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>
  timeout: number
  attestation: 'none'
  authenticatorSelection: { residentKey: string; userVerification: string }
  excludeCredentials: Array<{ type: 'public-key'; id: string; transports?: string[] }>
}

export interface PasskeyRequestOptions {
  challenge: string
  rpId: string
  timeout: number
  userVerification: string
  allowCredentials: Array<{ type: 'public-key'; id: string; transports?: string[] }>
}

export interface WebAuthnRegistrationPayload {
  id: string
  rawId: string
  type: string
  authenticatorAttachment?: string
  response: {
    clientDataJSON: string
    attestationObject: string
    transports?: string[]
  }
}

export interface WebAuthnAssertionPayload {
  id: string
  rawId: string
  type: string
  authenticatorAttachment?: string
  response: {
    clientDataJSON: string
    authenticatorData: string
    signature: string
    userHandle: string | null
  }
}

export interface AdminOverview {
  capabilities: {
    editorWrite: boolean
    mediaUpload: boolean
    publish: boolean
    mcp: boolean
  }
  site: {
    name: string | null
    settingsExists: boolean
    publicOrigin: string
  }
  counts: {
    publicArticles: number
    unlistedArticles: number
    drafts: number
    categories: number
    tags: number
  }
  media: {
    publicItems: number
    privateItems: number
    items: number
    bytes: number
  }
  views: {
    total: number
    trackedArticles: number
  }
  comments: CommentCounts
  release: {
    state: PublishStatus['state']
    current: ReleaseInfo | null
    previous: ReleaseInfo | null
    startedAt: string | null
    lastError: string | null
  }
  recentPosts: Array<{
    slug: string
    title: string
    category: string
    updatedAt: string
    views: number
  }>
  account: {
    username: string
    source: AdminAccount['source']
    mcp: AdminAccount['mcp']
  }
}

export interface AdminAccount {
  username: string
  source: 'environment' | 'database'
  updatedAt: string | null
  mcp: { enabled: boolean; status: 'design' | 'ready' }
  security: AccountSecuritySummary
}

export type McpScope =
  | 'public:read'
  | 'drafts:read'
  | 'drafts:write'
  | 'media:read'
  | 'publish:run'
  | 'release:rollback'

export interface AdminMcpToken {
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

export interface AdminMcpTokens {
  enabled: boolean
  tokenPepperConfigured: boolean
  tokens: AdminMcpToken[]
}

export interface AdminMcpApproval {
  id: number
  tokenId: string
  tokenLabel: string
  action: 'publish:run' | 'release:rollback'
  target: string
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'executed' | 'failed'
  createdAt: string
  expiresAt: string
  decidedAt: string | null
  decidedBy: string | null
  executedAt: string | null
}

export async function getAdminAccount(): Promise<AdminAccount> {
  const response = await fetch('/api/v1/admin/account', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取账户信息'), response.status)
  return response.json() as Promise<AdminAccount>
}

export async function updateAdminAccount(
  input: { currentPassword: string; username?: string; newPassword?: string },
  csrfToken: string,
): Promise<{ relogin: true; username: string; source: 'database'; updatedAt: string }> {
  const response = await fetch('/api/v1/admin/account', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '账户凭据更新失败'), response.status)
  return response.json() as Promise<{ relogin: true; username: string; source: 'database'; updatedAt: string }>
}

export async function startTotpSetup(csrfToken: string): Promise<{
  secret: string
  account: string
  issuer: string
  otpauthUri: string
}> {
  const response = await fetch('/api/v1/admin/account/mfa/totp/setup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法开始设置验证器应用'), response.status)
  return response.json()
}

export async function enableTotp(code: string, csrfToken: string): Promise<{
  enabled: true
  recoveryCodes: string[]
}> {
  const response = await fetch('/api/v1/admin/account/mfa/totp/enable', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ code }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '启用二次验证失败'), response.status)
  return response.json()
}

export async function disableTotp(currentPassword: string, csrfToken: string): Promise<{
  enabled: false
  passkeysRemaining: number
}> {
  const response = await fetch('/api/v1/admin/account/mfa/totp/disable', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ currentPassword }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '关闭二次验证失败'), response.status)
  return response.json()
}

export async function regenerateRecoveryCodes(currentPassword: string, csrfToken: string): Promise<{
  recoveryCodes: string[]
}> {
  const response = await fetch('/api/v1/admin/account/mfa/recovery-codes/regenerate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ currentPassword }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '重新生成恢复码失败'), response.status)
  return response.json()
}

export async function getAdminPasskeys(): Promise<AdminPasskey[]> {
  const response = await fetch('/api/v1/admin/account/passkeys', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取通行密钥'), response.status)
  const body = await json(response)
  return Array.isArray(body.passkeys) ? body.passkeys as AdminPasskey[] : []
}

export async function startPasskeyRegistration(csrfToken: string): Promise<{
  challengeId: string
  publicKey: PasskeyCreationOptions
}> {
  const response = await fetch('/api/v1/admin/account/passkeys/options', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法开始添加通行密钥'), response.status)
  const body = await json(response)
  if (typeof body.challengeId !== 'string' || !body.publicKey || typeof body.publicKey !== 'object') {
    throw new Error('Invalid passkey options response')
  }
  return body as unknown as { challengeId: string; publicKey: PasskeyCreationOptions }
}

export async function finishPasskeyRegistration(
  challengeId: string,
  label: string,
  credential: WebAuthnRegistrationPayload,
  csrfToken: string,
): Promise<{ passkey: AdminPasskey }> {
  const response = await fetch('/api/v1/admin/account/passkeys', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ challengeId, label, response: credential }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '添加通行密钥失败'), response.status)
  return response.json()
}

export async function deleteAdminPasskey(id: number, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/account/passkeys/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '删除通行密钥失败'), response.status)
}

export async function getAccountSessions(): Promise<{
  sessions: AdminSession[]
  policy: SessionPolicy
}> {
  const response = await fetch('/api/v1/admin/account/sessions', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取登录会话'), response.status)
  const body = await json(response)
  if (!body.policy || typeof body.policy !== 'object') throw new Error('Invalid session policy response')
  return {
    sessions: Array.isArray(body.sessions) ? body.sessions as AdminSession[] : [],
    policy: body.policy as unknown as SessionPolicy,
  }
}

export async function updateSessionPolicy(
  idleTimeoutMinutes: number | null,
  csrfToken: string,
): Promise<SessionPolicy> {
  const response = await fetch('/api/v1/admin/account/session-policy', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ idleTimeoutMinutes }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '保存会话过期设置失败'), response.status)
  return response.json()
}

export async function revokeAccountSession(id: number, csrfToken: string): Promise<{ revoked: number; current: boolean }> {
  const response = await fetch(`/api/v1/admin/account/sessions/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '撤销会话失败'), response.status)
  return response.json()
}

export async function revokeOtherSessions(csrfToken: string): Promise<{ revoked: number }> {
  const response = await fetch('/api/v1/admin/account/sessions/revoke-others', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '撤销其他会话失败'), response.status)
  return response.json()
}

export async function getMcpTokens(): Promise<AdminMcpTokens> {
  const response = await fetch('/api/v1/admin/mcp/tokens', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取 MCP 凭证'), response.status)
  return response.json() as Promise<AdminMcpTokens>
}

export async function createMcpToken(
  input: { label: string; scopes: McpScope[]; expiresInDays: number },
  csrfToken: string,
): Promise<{ secret: string; token: AdminMcpToken }> {
  const response = await fetch('/api/v1/admin/mcp/tokens', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'MCP 凭证创建失败'), response.status)
  return response.json() as Promise<{ secret: string; token: AdminMcpToken }>
}

export async function revokeMcpToken(id: number, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/mcp/tokens/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'MCP 凭证撤销失败'), response.status)
}

export async function getMcpApprovals(): Promise<{ approvals: AdminMcpApproval[] }> {
  const response = await fetch('/api/v1/admin/mcp/approvals', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取 MCP 审批队列'), response.status)
  return response.json() as Promise<{ approvals: AdminMcpApproval[] }>
}

export async function approveMcpApproval(
  id: number,
  csrfToken: string,
): Promise<{ approval: AdminMcpApproval; result: unknown }> {
  const response = await fetch(`/api/v1/admin/mcp/approvals/${id}/approve`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'MCP 审批执行失败'), response.status)
  return response.json() as Promise<{ approval: AdminMcpApproval; result: unknown }>
}

export async function rejectMcpApproval(
  id: number,
  csrfToken: string,
): Promise<{ approval: AdminMcpApproval }> {
  const response = await fetch(`/api/v1/admin/mcp/approvals/${id}/reject`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'MCP 审批拒绝失败'), response.status)
  return response.json() as Promise<{ approval: AdminMcpApproval }>
}

export interface AdminPostSummary {
  slug: string
  title: string
  summary: string
  category: string
  tags: string[]
  publishedAt: string
  updatedAt: string | null
  top: number
  template: string
  visibility: 'public' | 'unlisted' | 'password'
  cover: string | null
  views: number
}

async function json(response: Response) {
  const value: unknown = await response.json().catch(() => null)
  if (typeof value === 'object' && value !== null) return value as Record<string, unknown>
  return {}
}

async function errorMessage(response: Response, fallback: string) {
  const body = await json(response)
  return typeof body.error === 'string' ? body.error : fallback
}

export async function fetchSession(): Promise<SessionState> {
  const response = await fetch('/api/v1/auth/session', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to read the current session'), response.status)
  return response.json() as Promise<SessionState>
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const response = await fetch('/api/v1/auth/config', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取登录方式配置'), response.status)
  return response.json() as Promise<AuthConfig>
}

export async function login(username: string, password: string): Promise<LoginResponse> {
  const response = await fetch('/api/v1/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Login failed'), response.status)
  const body = await json(response)
  if (body.mfaRequired === true && typeof body.challengeToken === 'string') {
    return {
      mfaRequired: true,
      challengeToken: body.challengeToken,
      methods: Array.isArray(body.methods) ? body.methods as MfaMethod[] : ['totp', 'recovery'],
      expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : '',
    }
  }
  return completedLoginFrom(body)
}

function completedLoginFrom(body: Record<string, unknown>): CompletedLogin {
  const user = body.user as AdminUser | undefined
  if (!user?.username || typeof body.csrfToken !== 'string') {
    throw new Error('Invalid login response')
  }
  const session = body.session as SessionInfo | undefined
  return {
    user,
    csrfToken: body.csrfToken,
    session: {
      idleTimeoutMinutes: typeof session?.idleTimeoutMinutes === 'number' ? session.idleTimeoutMinutes : 1440,
      absoluteExpiresAt: typeof session?.absoluteExpiresAt === 'string' ? session.absoluteExpiresAt : '',
    },
  }
}

export async function verifyMfa(
  challengeToken: string,
  method: 'totp' | 'recovery',
  code: string,
): Promise<CompletedLogin> {
  const response = await fetch('/api/v1/auth/mfa/verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ challengeToken, method, code }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '二次验证失败'), response.status)
  return completedLoginFrom(await json(response))
}

export async function getMfaPasskeyOptions(challengeToken: string): Promise<{
  challengeId: string
  publicKey: PasskeyRequestOptions
}> {
  const response = await fetch('/api/v1/auth/mfa/passkey/options', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ challengeToken }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法开始通行密钥验证'), response.status)
  const body = await json(response)
  if (typeof body.challengeId !== 'string' || !body.publicKey || typeof body.publicKey !== 'object') {
    throw new Error('Invalid passkey options response')
  }
  return body as unknown as { challengeId: string; publicKey: PasskeyRequestOptions }
}

export async function verifyMfaPasskey(
  challengeToken: string,
  challengeId: string,
  credential: WebAuthnAssertionPayload,
): Promise<CompletedLogin> {
  const response = await fetch('/api/v1/auth/mfa/passkey/verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ challengeToken, challengeId, credential }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '通行密钥验证失败'), response.status)
  return completedLoginFrom(await json(response))
}

export async function getPasskeyLoginOptions(): Promise<{
  challengeId: string
  publicKey: PasskeyRequestOptions
}> {
  const response = await fetch('/api/v1/auth/passkey/options', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法开始通行密钥登录'), response.status)
  const body = await json(response)
  if (typeof body.challengeId !== 'string' || !body.publicKey || typeof body.publicKey !== 'object') {
    throw new Error('Invalid passkey options response')
  }
  return body as unknown as { challengeId: string; publicKey: PasskeyRequestOptions }
}

export async function verifyPasskeyLogin(
  challengeId: string,
  credential: WebAuthnAssertionPayload,
): Promise<CompletedLogin> {
  const response = await fetch('/api/v1/auth/passkey/verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ challengeId, credential }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '通行密钥登录失败'), response.status)
  return completedLoginFrom(await json(response))
}

export interface UploadedMedia {
  url: string
  width: number
  height: number
  bytes: number
  originalBytes: number
  sourceFormat: string
}

export async function uploadMedia(file: File, csrfToken: string): Promise<UploadedMedia> {
  return uploadTo(file, csrfToken, '/api/v1/admin/media')
}

/** Uploads into the private media store; the returned URL is article-scoped at render time. */
export async function uploadPrivateMedia(file: File, csrfToken: string): Promise<UploadedMedia> {
  return uploadTo(file, csrfToken, '/api/v1/admin/private-media')
}

async function uploadTo(file: File, csrfToken: string, endpoint: string): Promise<UploadedMedia> {
  const body = new FormData()
  body.append('file', file, file.name || 'image')
  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body,
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Image upload failed'), response.status)
  const value = await json(response)
  if (typeof value.url !== 'string' || typeof value.width !== 'number' || typeof value.height !== 'number') {
    throw new Error('Invalid upload response')
  }
  return value as unknown as UploadedMedia
}

export interface DraftSummary {
  slug: string
  title: string | null
  bytes: number
  modifiedAt: string
}

export interface DraftDocument {
  slug: string
  content: string
  digest: string
}

/** The server rejected If-Match: another session saved this draft first. */
export class DraftSaveConflict extends Error {
  constructor(readonly currentDigest: string | null) {
    super('服务器上的草稿已被修改，请重新加载后再保存。')
    this.name = 'DraftSaveConflict'
  }
}

export async function listDrafts(): Promise<DraftSummary[]> {
  const response = await fetch('/api/v1/admin/drafts', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load drafts'), response.status)
  const value = await json(response)
  return Array.isArray(value.drafts) ? value.drafts as DraftSummary[] : []
}

export async function getDraft(slug: string): Promise<DraftDocument> {  const response = await fetch(`/api/v1/admin/drafts/${encodeURIComponent(slug)}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to open the draft'), response.status)
  const value = await json(response)
  if (typeof value.content !== 'string' || typeof value.digest !== 'string') {
    throw new Error('Invalid draft response')
  }
  return { slug, content: value.content, digest: value.digest }
}

export async function putDraft(
  slug: string,
  content: string,
  baseDigest: string | null,
  csrfToken: string,
): Promise<{ digest: string }> {
  const response = await fetch(`/api/v1/admin/drafts/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
      // No If-Match means create-only; the server 409s if the slug exists.
      ...(baseDigest ? { 'if-match': `"${baseDigest}"` } : {}),
    },
    body: JSON.stringify({ content }),
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new DraftSaveConflict(typeof value.currentDigest === 'string' ? value.currentDigest : null)
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to save the draft'), response.status)
  const value = await json(response)
  if (typeof value.digest !== 'string') throw new Error('Invalid draft save response')
  return { digest: value.digest }
}

export async function deleteDraft(slug: string, digest: string, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/drafts/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      'x-csrf-token': csrfToken,
      'if-match': `"${digest}"`,
    },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to delete the draft'), response.status)
}

export interface MediaEntry {
  digest: string
  url: string
  bytes: number
  modifiedAt: string
}

export interface MediaReference {
  store: 'public' | 'drafts'
  file: string
}

/** Deletion was rejected because public posts or drafts still use this file. */
export class MediaReferencedError extends Error {
  constructor(readonly references: MediaReference[]) {
    super('该图片仍被内容引用，无法删除。')
    this.name = 'MediaReferencedError'
  }
}

export async function listMedia(): Promise<MediaEntry[]> {
  const response = await fetch('/api/v1/admin/media', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load media'), response.status)
  const value = await json(response)
  return Array.isArray(value.media) ? value.media as MediaEntry[] : []
}

export async function deleteMedia(digest: string, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/media/${encodeURIComponent(digest)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': csrfToken, accept: 'application/json' },
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new MediaReferencedError(Array.isArray(value.references) ? value.references as MediaReference[] : [])
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to delete the media'), response.status)
}

export async function promoteDraftPrivate(slug: string, password: string, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/drafts/${encodeURIComponent(slug)}/promote-private`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken, accept: 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Private promotion failed'), response.status)
}

export class PromoteConflict extends Error {
  constructor(readonly currentDigest: string | null) {
    super('The published article has changed on the server')
    this.name = 'PromoteConflict'
  }
}

export async function promoteDraft(
  slug: string,
  csrfToken: string,
  ifMatch?: string,
): Promise<{ digest: string }> {
  const response = await fetch(`/api/v1/admin/drafts/${encodeURIComponent(slug)}/promote`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'x-csrf-token': csrfToken,
      accept: 'application/json',
      ...(ifMatch ? { 'if-match': `"${ifMatch}"` } : {}),
    },
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new PromoteConflict(typeof value.currentDigest === 'string' ? value.currentDigest : null)
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Draft promotion failed'), response.status)
  const value = await json(response)
  if (typeof value.digest !== 'string') throw new Error('Invalid promotion response')
  return { digest: value.digest }
}

export interface ReleaseInfo {
  id: string
  builtAt: string
  files: number
  bytes: number
}

export interface PublishStatus {
  state: 'idle' | 'building' | 'scanning' | 'promoting' | 'failed'
  current: ReleaseInfo | null
  previous: ReleaseInfo | null
  history: ReleaseInfo[]
  startedAt: string | null
  lastError: string | null
  logTail: string[]
}

export async function getPublishStatus(): Promise<PublishStatus> {
  const response = await fetch('/api/v1/admin/publish/status', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to read publish status'), response.status)
  return response.json() as Promise<PublishStatus>
}

export async function startPublishBuild(csrfToken: string): Promise<void> {
  const response = await fetch('/api/v1/admin/publish/build', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': csrfToken, accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to start the publish build'), response.status)
}

export async function rollbackPublish(csrfToken: string, releaseId?: string): Promise<PublishStatus> {
  const response = await fetch('/api/v1/admin/publish/rollback', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      'x-csrf-token': csrfToken,
      accept: 'application/json',
    },
    body: JSON.stringify(releaseId ? { releaseId } : {}),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Rollback failed'), response.status)
  return response.json() as Promise<PublishStatus>
}

export interface AdminStats {
  totalViews: number
  publicArticleCount: number
  categories: Array<{ name: string; articles: number; views: number }>
  tags: Array<{ name: string; articles: number; views: number }>
  articles: Array<{
    slug: string
    title: string | null
    category: string | null
    publishedAt: string | null
    views: number
    updatedAt: string | null
  }>
}

export async function getStats(): Promise<AdminStats> {
  const response = await fetch('/api/v1/admin/stats', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load statistics'), response.status)
  return response.json() as Promise<AdminStats>
}

export async function logout(csrfToken: string) {  const response = await fetch('/api/v1/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Logout failed'), response.status)
}

export async function fetchOverview(): Promise<AdminOverview> {
  const response = await fetch('/api/v1/admin/overview', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load the administration overview'), response.status)
  return response.json() as Promise<AdminOverview>
}

export async function fetchAdminPosts(): Promise<AdminPostSummary[]> {
  const response = await fetch('/api/v1/admin/posts', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load the article list'), response.status)
  const body = await response.json() as { posts?: AdminPostSummary[] }
  return Array.isArray(body.posts) ? body.posts : []
}

export interface ArticleDocument {
  content: string
  digest: string
}

/** The server rejected If-Match: another session saved this article first. */
export class ArticleSaveConflict extends Error {
  constructor(readonly currentDigest: string | null) {
    super('服务器上的文章已被修改，请重新加载后再保存。')
    this.name = 'ArticleSaveConflict'
  }
}

async function articleJson(response: Response) {
  const value = await json(response)
  if (typeof value.content !== 'string' || typeof value.digest !== 'string') {
    throw new Error('Invalid article response')
  }
  return { content: value.content, digest: value.digest }
}

export async function getAdminArticle(slug: string): Promise<ArticleDocument> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法打开这篇文章'), response.status)
  return articleJson(response)
}

export async function putAdminArticle(
  slug: string,
  content: string,
  digest: string,
  csrfToken: string,
): Promise<{ digest: string }> {
  const encoded = await encodeArticleSaveBody(content)
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      ...(encoded.contentEncoding ? { 'content-encoding': encoded.contentEncoding } : {}),
      accept: 'application/json',
      'x-csrf-token': csrfToken,
      'if-match': `"${digest}"`,
    },
    body: encoded.body,
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new ArticleSaveConflict(typeof value.currentDigest === 'string' ? value.currentDigest : null)
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, '保存失败'), response.status)
  const value = await json(response)
  if (typeof value.digest !== 'string') throw new Error('Invalid save response')
  return { digest: value.digest }
}

export async function unpublishAdminArticle(slug: string, csrfToken: string): Promise<{ digest: string }> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}/unpublish`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '下线失败'), response.status)
  const value = await json(response)
  return { digest: typeof value.digest === 'string' ? value.digest : '' }
}

export async function trashAdminArticle(slug: string, digest: string, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': csrfToken, 'if-match': `"${digest}"` },
  })
  if (!response.ok && response.status !== 204) {
    throw new ApiError(await errorMessage(response, '删除失败'), response.status)
  }
}

export interface ArticleRevision {
  name: string
  bytes: number
  modifiedAt: string
}

export async function listAdminRevisions(slug: string): Promise<ArticleRevision[]> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}/revisions`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取修订历史'), response.status)
  const value = await json(response)
  return Array.isArray(value.revisions) ? value.revisions as ArticleRevision[] : []
}

export async function readAdminRevision(slug: string, name: string): Promise<{ content: string; digest: string }> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}/revisions/${encodeURIComponent(name)}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取该修订'), response.status)
  const value = await json(response)
  if (typeof value.content !== 'string') throw new Error('Invalid revision response')
  return { content: value.content, digest: typeof value.digest === 'string' ? value.digest : '' }
}

export async function restoreAdminRevision(
  slug: string,
  name: string,
  digest: string,
  csrfToken: string,
): Promise<{ digest: string }> {
  const response = await fetch(`/api/v1/admin/posts/${encodeURIComponent(slug)}/revisions/${encodeURIComponent(name)}/restore`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken, 'if-match': `"${digest}"` },
    body: '{}',
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new ArticleSaveConflict(typeof value.currentDigest === 'string' ? value.currentDigest : null)
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, '恢复失败'), response.status)
  const value = await json(response)
  return { digest: typeof value.digest === 'string' ? value.digest : '' }
}

export type MediaLibraryStore = 'public' | 'private'

export interface MediaLibraryItem {
  url: string
  preview: string
  bytes: number
  modifiedAt: string
  alt: string
  caption: string
}

export interface MediaLibraryListing {
  store: MediaLibraryStore
  totalBytes: number
  items: MediaLibraryItem[]
}

export async function fetchMediaLibrary(store: MediaLibraryStore = 'public'): Promise<MediaLibraryListing> {
  const response = await fetch(`/api/v1/admin/media/library?store=${store}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取媒体库'), response.status)
  const value = await json(response)
  const items = Array.isArray(value.items) ? value.items as MediaLibraryItem[] : []
  return {
    store: value.store === 'private' ? 'private' : 'public',
    totalBytes: typeof value.totalBytes === 'number' ? value.totalBytes : 0,
    items,
  }
}

export async function listMediaLibrary(): Promise<MediaLibraryItem[]> {
  return (await fetchMediaLibrary('public')).items
}

export interface MediaLibraryReference {
  store: 'public' | 'drafts' | 'private'
  file: string
}

export interface MediaLibraryDetail extends MediaLibraryItem {
  width: number | null
  height: number | null
  references: MediaLibraryReference[]
}

export async function fetchMediaLibraryInfo(
  store: MediaLibraryStore,
  url: string,
): Promise<MediaLibraryDetail> {
  const response = await fetch(
    `/api/v1/admin/media/library/info?store=${store}&url=${encodeURIComponent(url)}`,
    { credentials: 'same-origin', headers: { accept: 'application/json' } },
  )
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取媒体详情'), response.status)
  const value = await json(response)
  if (!value.item || typeof value.item !== 'object') throw new Error('Invalid media detail response')
  return value.item as MediaLibraryDetail
}

export async function saveMediaLibraryMetadata(
  store: MediaLibraryStore,
  url: string,
  alt: string,
  caption: string,
  csrfToken: string,
): Promise<{ alt: string; caption: string }> {
  const response = await fetch(`/api/v1/admin/media/library/metadata?store=${store}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ url, alt, caption }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '保存说明失败'), response.status)
  const value = await json(response)
  return {
    alt: typeof value.alt === 'string' ? value.alt : '',
    caption: typeof value.caption === 'string' ? value.caption : '',
  }
}

export interface MediaLibraryUsage {
  total: number
  orphanCount: number
  orphans: string[]
  references: Record<string, MediaLibraryReference[]>
}

export async function fetchMediaLibraryUsage(store: MediaLibraryStore): Promise<MediaLibraryUsage> {
  const response = await fetch(`/api/v1/admin/media/library/usage?store=${store}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法扫描引用'), response.status)
  return response.json() as Promise<MediaLibraryUsage>
}

export interface MediaDeleteSkip {
  url: string
  reason: 'referenced' | 'invalid' | 'not-found' | 'derivative'
  references?: MediaLibraryReference[]
}

export interface MediaDeleteResult {
  deleted: string[]
  skipped: MediaDeleteSkip[]
}

export async function deleteMediaLibrary(
  store: MediaLibraryStore,
  urls: string[],
  csrfToken: string,
): Promise<MediaDeleteResult> {
  const response = await fetch(`/api/v1/admin/media/library/delete?store=${store}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ urls }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '删除失败'), response.status)
  return response.json() as Promise<MediaDeleteResult>
}

export type CommentStatus = 'pending' | 'approved' | 'rejected'

export interface CommentCounts {
  pending: number
  approved: number
  rejected: number
  total: number
}

export interface AdminComment {
  id: number
  page: string
  parentId: number | null
  author: string
  website: string
  body: string
  status: CommentStatus
  createdAt: string
  reviewedAt: string | null
}

export async function fetchAdminComments(options: {
  status?: CommentStatus | 'all'
  page?: string
  limit?: number
  offset?: number
} = {}): Promise<{ comments: AdminComment[]; counts: CommentCounts; total: number }> {
  const params = new URLSearchParams()
  params.set('status', options.status ?? 'pending')
  if (options.page) params.set('page', options.page)
  if (options.limit) params.set('limit', String(options.limit))
  if (options.offset) params.set('offset', String(options.offset))
  const response = await fetch(`/api/v1/admin/comments?${params.toString()}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取评论'), response.status)
  const value = await json(response)
  return {
    comments: Array.isArray(value.comments) ? value.comments as AdminComment[] : [],
    counts: value.counts && typeof value.counts === 'object'
      ? value.counts as CommentCounts
      : { pending: 0, approved: 0, rejected: 0, total: 0 },
    total: typeof value.total === 'number' ? value.total : 0,
  }
}

export async function updateCommentStatus(
  id: number,
  status: CommentStatus,
  csrfToken: string,
): Promise<AdminComment> {
  const response = await fetch(`/api/v1/admin/comments/${id}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ status }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '更新评论状态失败'), response.status)
  const value = await json(response)
  if (!value.comment || typeof value.comment !== 'object') throw new Error('Invalid comment response')
  return value.comment as AdminComment
}

export async function bulkUpdateComments(
  ids: number[],
  action: 'approve' | 'reject' | 'delete',
  csrfToken: string,
): Promise<{ updated: number }> {
  const response = await fetch('/api/v1/admin/comments/bulk', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ ids, action }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '批量操作失败'), response.status)
  const value = await json(response)
  return { updated: typeof value.updated === 'number' ? value.updated : 0 }
}

export async function fetchCommentBlocklist(): Promise<string[]> {
  const response = await fetch('/api/v1/admin/comments/blocklist', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取屏蔽词'), response.status)
  const value = await json(response)
  return Array.isArray(value.terms) ? value.terms as string[] : []
}

export async function saveCommentBlocklist(terms: string[], csrfToken: string): Promise<string[]> {
  const response = await fetch('/api/v1/admin/comments/blocklist', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ terms }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '保存屏蔽词失败'), response.status)
  const value = await json(response)
  return Array.isArray(value.terms) ? value.terms as string[] : []
}

export interface BackupManifest {
  id: string
  file: string
  createdAt: string
  bytes: number
  sha256: string
  files: number
  contentFiles: number
  mediaFiles: number
  databaseBytes: number
  trigger?: 'manual' | 'scheduled' | 'safety'
}

export interface BackupScheduleInfo {
  enabled: boolean
  intervalHours: number
  retention: number
  lastBackupAt: string | null
  nextRunAt: string | null
}

export async function fetchBackups(): Promise<{
  backups: BackupManifest[]
  schedule: BackupScheduleInfo | null
}> {
  const response = await fetch('/api/v1/admin/backups', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取备份列表'), response.status)
  const value = await json(response)
  return {
    backups: Array.isArray(value.backups) ? value.backups as BackupManifest[] : [],
    schedule: value.schedule && typeof value.schedule === 'object'
      ? value.schedule as BackupScheduleInfo
      : null,
  }
}

export async function createBackup(csrfToken: string): Promise<BackupManifest> {
  const response = await fetch('/api/v1/admin/backups', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '创建备份失败'), response.status)
  return response.json() as Promise<BackupManifest>
}

export async function verifyBackup(id: string, csrfToken: string): Promise<{ ok: boolean; expected: string; actual: string }> {
  const response = await fetch(`/api/v1/admin/backups/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '校验备份失败'), response.status)
  return response.json() as Promise<{ ok: boolean; expected: string; actual: string }>
}

export async function deleteBackup(id: string, csrfToken: string): Promise<void> {
  const response = await fetch(`/api/v1/admin/backups/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'x-csrf-token': csrfToken },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '删除备份失败'), response.status)
}

export async function restoreBackup(id: string, csrfToken: string): Promise<{
  restored: boolean
  restartRequired: boolean
  safetyBackup: BackupManifest
  files: number
  bytes: number
  contentRestored: boolean
  mediaRestored: boolean
  privateMediaRestored: boolean
  republishRequired: boolean
}> {
  const response = await fetch(`/api/v1/admin/backups/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ confirm: 'RESTORE' }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '恢复备份失败'), response.status)
  return response.json()
}

export interface AuditEntry {
  id: number
  actor: string
  action: string
  target: string
  created_at: string
}

export async function fetchAudit(options: {
  action?: string | undefined
  limit?: number
  offset?: number
} = {}): Promise<{ entries: AuditEntry[]; total: number }> {
  const params = new URLSearchParams()
  if (options.action) params.set('action', options.action)
  if (options.limit) params.set('limit', String(options.limit))
  if (options.offset) params.set('offset', String(options.offset))
  const response = await fetch(`/api/v1/admin/audit?${params.toString()}`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取审计日志'), response.status)
  const value = await json(response)
  return {
    entries: Array.isArray(value.entries) ? value.entries as AuditEntry[] : [],
    total: typeof value.total === 'number' ? value.total : 0,
  }
}

export interface SiteSettingsDocument {
  settings: SiteSettings
  yaml: string
  digest: string | null
  exists: boolean
}

export async function getSiteSettings(): Promise<SiteSettingsDocument> {
  const response = await fetch('/api/v1/admin/site-settings', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, '无法读取站点设置'), response.status)
  const value = await json(response)
  if (!value.settings || typeof value.settings !== 'object') throw new Error('Invalid site settings response')
  return value as unknown as SiteSettingsDocument
}

/** The settings file changed after this editor loaded it. */
export class SiteSettingsSaveConflict extends Error {
  constructor(readonly currentDigest: string | null) {
    super('服务器上的站点设置已变化，请重新加载后再保存。')
    this.name = 'SiteSettingsSaveConflict'
  }
}

export async function putSiteSettings(
  settings: SiteSettings,
  digest: string | null,
  csrfToken: string,
): Promise<SiteSettingsDocument> {
  const response = await fetch('/api/v1/admin/site-settings', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-csrf-token': csrfToken,
      ...(digest ? { 'if-match': `"${digest}"` } : {}),
    },
    body: JSON.stringify({ settings }),
  })
  if (response.status === 409) {
    const value = await json(response)
    throw new SiteSettingsSaveConflict(typeof value.currentDigest === 'string' ? value.currentDigest : null)
  }
  if (!response.ok) throw new ApiError(await errorMessage(response, '保存站点设置失败'), response.status)
  const value = await json(response)
  if (!value.settings || typeof value.settings !== 'object') throw new Error('Invalid site settings save response')
  return value as unknown as SiteSettingsDocument
}
