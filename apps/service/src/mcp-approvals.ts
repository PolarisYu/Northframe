export const MCP_APPROVAL_ACTIONS = ['publish:run', 'release:rollback'] as const
export type McpApprovalAction = (typeof MCP_APPROVAL_ACTIONS)[number]
export type McpApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'executed' | 'failed'
export const MCP_APPROVAL_DEFAULT_MINUTES = 15
export const MCP_APPROVAL_MAX_MINUTES = 60
export const MCP_MAX_PENDING_APPROVALS = 10

export class McpApprovalError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'McpApprovalError'
  }
}

export interface McpApprovalSummary {
  id: number
  tokenId: string
  tokenLabel: string
  action: McpApprovalAction
  target: string
  status: McpApprovalStatus
  createdAt: string
  expiresAt: string
  decidedAt: string | null
  decidedBy: string | null
  executedAt: string | null
}

interface ApprovalRow {
  id: number
  token_id: string
  token_label: string | null
  action: McpApprovalAction
  target: string
  status: McpApprovalStatus
  created_at: string
  expires_at: string
  decided_at: string | null
  decided_by: string | null
  executed_at: string | null
}

interface DatabaseLike {
  createMcpApproval(input: {
    tokenId: string
    action: McpApprovalAction
    target: string
    createdAt: string
    expiresAt: string
  }): number
  listMcpApprovals(): ApprovalRow[]
  getMcpApproval(id: number): ApprovalRow | undefined
  countPendingMcpApprovals(tokenId: string, now: string): number
  claimMcpApproval(id: number, decidedAt: string, decidedBy: string, now: string): number
  finishMcpApproval(id: number, status: 'executed' | 'failed', executedAt: string): number
  rejectMcpApproval(id: number, decidedAt: string, decidedBy: string): number
  cancelPendingMcpApprovals(tokenDbId: number, now: string): number
}

function normalizeAction(raw: unknown): McpApprovalAction {
  if (typeof raw !== 'string' || !(MCP_APPROVAL_ACTIONS as readonly string[]).includes(raw)) {
    throw new McpApprovalError('无效的 MCP 审批动作。')
  }
  return raw as McpApprovalAction
}

function normalizeTarget(action: McpApprovalAction, raw: unknown) {
  if (action === 'publish:run') {
    if (raw !== undefined && raw !== null && raw !== '') {
      throw new McpApprovalError('发布请求不接受额外目标参数。')
    }
    return ''
  }
  if (raw === undefined || raw === null || raw === '') return 'previous'
  if (typeof raw !== 'string' || !/^[a-f0-9]{12}$/.test(raw)) {
    throw new McpApprovalError('回滚目标必须是 12 位发布 ID 或留空。')
  }
  return raw
}

function normalizeMinutes(raw: unknown) {
  if (raw === undefined || raw === null) return MCP_APPROVAL_DEFAULT_MINUTES
  if (!Number.isSafeInteger(raw) || (raw as number) < 1 || (raw as number) > MCP_APPROVAL_MAX_MINUTES) {
    throw new McpApprovalError(`审批有效期必须是 1–${MCP_APPROVAL_MAX_MINUTES} 分钟的整数。`)
  }
  return raw as number
}

export class McpApprovalService {
  constructor(
    private readonly database: DatabaseLike,
    private readonly now: () => number = Date.now,
  ) {}

  private summary(row: ApprovalRow): McpApprovalSummary {
    const expired = row.status === 'pending' && Date.parse(row.expires_at) <= this.now()
    return {
      id: row.id,
      tokenId: row.token_id,
      tokenLabel: row.token_label ?? '',
      action: row.action,
      target: row.target,
      status: expired ? 'expired' : row.status,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      decidedAt: row.decided_at,
      decidedBy: row.decided_by,
      executedAt: row.executed_at,
    }
  }

  list(): McpApprovalSummary[] {
    return this.database.listMcpApprovals().map((row) => this.summary(row))
  }

  get(id: number): McpApprovalSummary | null {
    const row = this.database.getMcpApproval(id)
    return row ? this.summary(row) : null
  }

  create(
    token: { tokenId: string },
    input: { action: unknown; target?: unknown; expiresInMinutes?: unknown },
  ): McpApprovalSummary {
    const action = normalizeAction(input.action)
    const target = normalizeTarget(action, input.target)
    const minutes = normalizeMinutes(input.expiresInMinutes)
    const nowMs = this.now()
    const nowIso = new Date(nowMs).toISOString()
    if (this.database.countPendingMcpApprovals(token.tokenId, nowIso) >= MCP_MAX_PENDING_APPROVALS) {
      throw new McpApprovalError('待审批请求过多，请等待当前请求处理。', 429)
    }
    const id = this.database.createMcpApproval({
      tokenId: token.tokenId,
      action,
      target,
      createdAt: nowIso,
      expiresAt: new Date(nowMs + minutes * 60 * 1000).toISOString(),
    })
    return this.get(id)!
  }

  /** Atomically claim a pending, unexpired approval for single-use execution. */
  claim(id: number, decidedBy: string): McpApprovalSummary {
    if (!Number.isSafeInteger(id) || id < 1) throw new McpApprovalError('无效的审批 ID。')
    const row = this.database.getMcpApproval(id)
    if (!row) throw new McpApprovalError('审批请求不存在。', 404)
    if (row.status !== 'pending') throw new McpApprovalError('审批请求已处理或已失效。', 409)
    const nowIso = new Date(this.now()).toISOString()
    if (Date.parse(row.expires_at) <= this.now()) throw new McpApprovalError('审批请求已过期。', 409)
    if (this.database.claimMcpApproval(id, nowIso, decidedBy, nowIso) !== 1) {
      throw new McpApprovalError('审批请求已处理或已失效。', 409)
    }
    return this.get(id)!
  }

  finish(id: number, status: 'executed' | 'failed'): McpApprovalSummary {
    this.database.finishMcpApproval(id, status, new Date(this.now()).toISOString())
    return this.get(id)!
  }

  /** Invalidate every still-pending request created by a revoked token. */
  cancelPendingForToken(tokenDbId: number): number {
    return this.database.cancelPendingMcpApprovals(tokenDbId, new Date(this.now()).toISOString())
  }

  reject(id: number, decidedBy: string): McpApprovalSummary {
    if (!Number.isSafeInteger(id) || id < 1) throw new McpApprovalError('无效的审批 ID。')
    const row = this.database.getMcpApproval(id)
    if (!row) throw new McpApprovalError('审批请求不存在。', 404)
    if (row.status !== 'pending') throw new McpApprovalError('审批请求已处理或已失效。', 409)
    const nowIso = new Date(this.now()).toISOString()
    if (this.database.rejectMcpApproval(id, nowIso, decidedBy) !== 1) {
      throw new McpApprovalError('审批请求已处理或已失效。', 409)
    }
    return this.get(id)!
  }
}
