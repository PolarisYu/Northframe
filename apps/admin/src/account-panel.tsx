import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  approveMcpApproval,
  createMcpToken,
  getAdminAccount,
  getMcpApprovals,
  getMcpTokens,
  rejectMcpApproval,
  revokeMcpToken,
  updateAdminAccount,
  type AdminAccount,
  type AdminMcpApproval,
  type AdminMcpToken,
  type AdminMcpTokens,
  type McpScope,
} from './auth'

const MCP_APPROVAL_LABELS: Record<AdminMcpApproval['status'], string> = {
  pending: '待审批',
  approved: '已批准',
  rejected: '已拒绝',
  expired: '已过期',
  executed: '已执行',
  failed: '执行失败',
}

const MCP_SCOPE_OPTIONS: Array<{ scope: McpScope; label: string; description: string }> = [
  { scope: 'public:read', label: 'PUBLIC', description: '公开文章搜索、列表、读取与站点信息' },
  { scope: 'drafts:read', label: 'DRAFTS READ', description: '读取草稿列表、正文与修订（分块）' },
  { scope: 'drafts:write', label: 'DRAFTS WRITE', description: '创建和更新草稿；不能发布或删除公开文章' },
  { scope: 'media:read', label: 'MEDIA READ', description: '列出公开媒体元数据；不能读取私有媒体或文件内容' },
  { scope: 'publish:run', label: 'PUBLISH', description: '申请发布构建；必须在控制台人工批准后执行' },
  { scope: 'release:rollback', label: 'ROLLBACK', description: '申请版本回滚；必须在控制台人工批准后执行' },
]

function formatTime(value: string | null) {
  if (!value) return '—'
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toLocaleString('zh-CN') : value
}

export function AccountPanel({
  csrfToken,
  username,
  onCredentialsChanged,
}: {
  csrfToken: string
  username: string
  onCredentialsChanged: (message: string) => void
}) {
  const [account, setAccount] = useState<AdminAccount | null>(null)
  const [usernameInput, setUsernameInput] = useState(username)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [mcp, setMcp] = useState<AdminMcpTokens | null>(null)
  const [approvals, setApprovals] = useState<AdminMcpApproval[]>([])
  const [mcpBusy, setMcpBusy] = useState(false)
  const [approvalBusyId, setApprovalBusyId] = useState<number | null>(null)
  const [confirmApprovalId, setConfirmApprovalId] = useState<number | null>(null)
  const [mcpLoading, setMcpLoading] = useState(true)
  const [tokenLabel, setTokenLabel] = useState('')
  const [tokenScopes, setTokenScopes] = useState<McpScope[]>(['public:read'])
  const [tokenDays, setTokenDays] = useState(30)
  const [createdSecret, setCreatedSecret] = useState<{ token: AdminMcpToken; secret: string } | null>(null)
  const [secretCopied, setSecretCopied] = useState(false)
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    getAdminAccount().then((value) => {
      if (!active) return
      setAccount(value)
      setUsernameInput(value.username)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : '无法读取账户信息')
    })
    return () => { active = false }
  }, [])

  const refreshMcpData = useCallback(async () => {
    const [tokenData, approvalData] = await Promise.all([getMcpTokens(), getMcpApprovals()])
    setMcp(tokenData)
    setApprovals(approvalData.approvals)
    return tokenData
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([getMcpTokens(), getMcpApprovals()]).then(([tokenData, approvalData]) => {
      if (!active) return
      setMcp(tokenData)
      setApprovals(approvalData.approvals)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : '无法读取 MCP 状态')
    }).finally(() => {
      if (active) setMcpLoading(false)
    })
    return () => { active = false }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setNotice('')
    const nextUsername = usernameInput.trim()
    if (!nextUsername) {
      setError('用户名不能为空。')
      return
    }
    if (newPassword && newPassword.length < 16) {
      setError('新密码至少 16 个字符。')
      return
    }
    if (newPassword && newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致。')
      return
    }
    if (account && nextUsername === account.username && !newPassword) {
      setError('用户名和新密码都没有变化。')
      return
    }
    setBusy(true)
    try {
      const result = await updateAdminAccount({
        currentPassword,
        username: nextUsername,
        ...(newPassword ? { newPassword } : {}),
      }, csrfToken)
      setNotice(`凭据已更新为 ${result.username}。所有会话已注销，请重新登录。`)
      onCredentialsChanged('账户凭据已更新，请使用新的用户名和密码重新登录。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '账户凭据更新失败')
    } finally {
      setBusy(false)
    }
  }

  function toggleScope(scope: McpScope, checked: boolean) {
    setTokenScopes((current) => (
      checked
        ? (current.includes(scope) ? current : [...current, scope])
        : current.filter((value) => value !== scope)
    ))
  }

  async function generateToken(event: FormEvent) {
    event.preventDefault()
    if (mcpBusy) return
    setError('')
    setNotice('')
    const label = tokenLabel.trim()
    if (!label) {
      setError('请填写 MCP 凭证名称。')
      return
    }
    if (tokenScopes.length === 0) {
      setError('至少选择一个作用域。')
      return
    }
    if (!Number.isSafeInteger(tokenDays) || tokenDays < 1 || tokenDays > 90) {
      setError('有效期需为 1–90 天。')
      return
    }
    setMcpBusy(true)
    try {
      const result = await createMcpToken({ label, scopes: tokenScopes, expiresInDays: tokenDays }, csrfToken)
      setCreatedSecret(result)
      setSecretCopied(false)
      setTokenLabel('')
      setConfirmRevokeId(null)
      await refreshMcpData()
      setNotice(`MCP 凭证「${result.token.label}」已生成；请立即复制仅显示一次的密钥。`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'MCP 凭证创建失败')
    } finally {
      setMcpBusy(false)
    }
  }

  async function copySecret() {
    if (!createdSecret) return
    try {
      await navigator.clipboard.writeText(createdSecret.secret)
      setSecretCopied(true)
    } catch {
      setError('无法自动复制，请手动选择密钥文本。')
    }
  }

  async function revokeToken(id: number) {
    if (mcpBusy) return
    setError('')
    setNotice('')
    setMcpBusy(true)
    try {
      await revokeMcpToken(id, csrfToken)
      setConfirmRevokeId(null)
      if (createdSecret?.token.id === id) setCreatedSecret(null)
      await refreshMcpData()
      setNotice('MCP 凭证已撤销，后续请求立即失效。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'MCP 凭证撤销失败')
    } finally {
      setMcpBusy(false)
    }
  }

  async function approveApproval(approval: AdminMcpApproval) {
    if (approvalBusyId !== null) return
    setError('')
    setNotice('')
    setApprovalBusyId(approval.id)
    try {
      const result = await approveMcpApproval(approval.id, csrfToken)
      setConfirmApprovalId(null)
      await refreshMcpData()
      const started = (result.result as { id?: string } | null)?.id
      setNotice(approval.action === 'publish:run'
        ? `已批准并启动发布构建${started ? `（${started}）` : ''}。`
        : '已批准并执行版本回滚。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'MCP 审批执行失败')
      await refreshMcpData().catch(() => undefined)
    } finally {
      setApprovalBusyId(null)
    }
  }

  async function rejectApproval(approval: AdminMcpApproval) {
    if (approvalBusyId !== null) return
    setError('')
    setNotice('')
    setApprovalBusyId(approval.id)
    try {
      await rejectMcpApproval(approval.id, csrfToken)
      setConfirmApprovalId(null)
      await refreshMcpData()
      setNotice('MCP 审批请求已拒绝。')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'MCP 审批拒绝失败')
      await refreshMcpData().catch(() => undefined)
    } finally {
      setApprovalBusyId(null)
    }
  }

  const pepperReady = mcp?.tokenPepperConfigured ?? account?.mcp.status === 'ready'
  const mcpEnabled = mcp?.enabled ?? account?.mcp.enabled ?? false
  const mcpStatusLabel = mcpEnabled ? '开关开启' : pepperReady ? '凭证管理就绪' : '设计阶段'
  const mcpStatusTitle = mcpEnabled
    ? 'MCP Streamable HTTP 已开启 · 需独立 Bearer 凭证'
    : pepperReady
      ? 'MCP 默认关闭 · 可管理凭证与审批'
      : '未启用'

  return (
    <section className="console-main account-page">
      <header className="account-head">
        <div>
          <p className="eyebrow">ACCOUNT / LOCAL ADMINISTRATOR</p>
          <h1>用户设置</h1>
          <p>管理控制台登录凭据与 MCP 独立凭证。</p>
        </div>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {notice ? <p className="panel-note" role="status">{notice}</p> : null}

      <section className="account-identity">
        <span className="user-tile is-large" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <circle cx="12" cy="7.5" r="4.2" fill="currentColor" />
            <path d="M3.5 23c0-4.8 3.8-8.7 8.5-8.7s8.5 3.9 8.5 8.7" fill="currentColor" />
          </svg>
        </span>
        <div>
          <strong>{account?.username ?? username}</strong>
          <span>
            {account
              ? account.source === 'database'
                ? `控制台凭据 · 更新于 ${new Date(account.updatedAt ?? Date.now()).toLocaleString('zh-CN')}`
                : '当前使用部署环境变量中的初始凭据'
              : '正在读取账户信息…'}
          </span>
        </div>
        <span className="account-source-badge">
          {account ? (account.source === 'database' ? 'CONTROL PANEL' : 'ENVIRONMENT') : 'LOADING'}
        </span>
      </section>

      <section className="settings-group">
        <header><span>01</span><div><h2>登录凭据</h2><p>修改用户名或密码需要验证当前密码；保存后所有会话立即注销。</p></div></header>
        <form className="settings-fields" onSubmit={(event) => void save(event)}>
          <label>
            <span>用户名</span>
            <input
              value={usernameInput}
              maxLength={64}
              autoComplete="username"
              onChange={(event) => setUsernameInput(event.target.value)}
            />
          </label>
          <label>
            <span>当前密码</span>
            <input
              type="password"
              value={currentPassword}
              maxLength={256}
              autoComplete="current-password"
              required
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </label>
          <label>
            <span>新密码（留空则保持不变）</span>
            <input
              type="password"
              value={newPassword}
              maxLength={256}
              autoComplete="new-password"
              placeholder="至少 16 个字符"
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </label>
          <label>
            <span>确认新密码</span>
            <input
              type="password"
              value={confirmPassword}
              maxLength={256}
              autoComplete="new-password"
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>
          <div className="account-form-actions">
            <button type="submit" className="is-primary" disabled={busy}>
              {busy ? '正在更新…' : '保存凭据'}
            </button>
            <span>修改后会返回登录页；旧密码立即失效。</span>
          </div>
        </form>
      </section>

      <section className="settings-group">
        <header><span>02</span><div><h2>MCP 接口</h2><p>默认关闭的独立自动化接口；支持只读公开内容、草稿读写与人工审批的发布/回滚。</p></div></header>
        <div className="account-mcp">
          <div className="account-mcp-status">
            <span className="overview-chip">{mcpLoading ? '读取中' : mcpStatusLabel}</span>
            <strong>{mcpLoading ? '正在读取凭证状态…' : mcpStatusTitle}</strong>
            <p>MCP 凭证不会复用管理员密码、Session 或 CSRF Token；服务端仅保存带部署 pepper 的 HMAC-SHA-256 哈希，密钥只在创建时显示一次。</p>
          </div>

          {createdSecret ? (
            <div className="account-mcp-secret" role="status">
              <div>
                <strong>新凭证「{createdSecret.token.label}」</strong>
                <p>这是唯一一次显示完整密钥；关闭或离开页面后无法再次查看。</p>
              </div>
              <code>{createdSecret.secret}</code>
              <div className="account-mcp-actions">
                <button type="button" onClick={() => void copySecret()}>
                  {secretCopied ? '已复制' : '复制密钥'}
                </button>
                <button type="button" onClick={() => setCreatedSecret(null)}>我已保存，关闭</button>
              </div>
            </div>
          ) : null}

          {!mcpLoading && pepperReady ? (
            <form className="account-mcp-token-form" onSubmit={(event) => void generateToken(event)}>
              <div className="account-mcp-form-row">
                <label>
                  <span>凭证名称</span>
                  <input
                    value={tokenLabel}
                    maxLength={80}
                    placeholder="例如：本地阅读客户端"
                    onChange={(event) => setTokenLabel(event.target.value)}
                  />
                </label>
                <label>
                  <span>有效期（天）</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={tokenDays}
                    onChange={(event) => setTokenDays(Number(event.target.value))}
                  />
                </label>
              </div>
              <fieldset className="account-mcp-scopes">
                <legend>作用域（最小权限，默认只勾选公开只读）</legend>
                {MCP_SCOPE_OPTIONS.map((option) => (
                  <label key={option.scope}>
                    <input
                      type="checkbox"
                      checked={tokenScopes.includes(option.scope)}
                      onChange={(event) => toggleScope(option.scope, event.target.checked)}
                    />
                    <span>{option.label}</span>
                    <small>{option.description}</small>
                  </label>
                ))}
              </fieldset>
              <div className="account-mcp-actions">
                <button type="submit" className="is-primary" disabled={mcpBusy}>
                  {mcpBusy ? '正在生成…' : '生成 MCP 凭证'}
                </button>
                <small>令牌创建后仅显示一次密钥；撤销立即生效。</small>
              </div>
            </form>
          ) : null}

          {!mcpLoading && !pepperReady ? (
            <div className="account-mcp-actions">
              <button type="button" disabled>生成 MCP 凭证（需要配置 pepper）</button>
              <small>在部署环境设置 32–512 字符的 `NORTHFRAME_MCP_TOKEN_PEPPER` 后即可管理凭证。</small>
            </div>
          ) : null}

          <div className="account-mcp-token-list">
            <h3>现有凭证</h3>
            {mcpLoading ? <p>正在读取…</p> : null}
            {!mcpLoading && (mcp?.tokens.length ?? 0) === 0 ? <p>还没有 MCP 凭证。</p> : null}
            {(mcp?.tokens ?? []).map((token) => {
              const inactive = Boolean(token.revokedAt) || token.expired
              return (
                <article key={token.id} className={inactive ? 'account-mcp-token is-inactive' : 'account-mcp-token'}>
                  <div>
                    <strong>{token.label}</strong>
                    <span className="account-mcp-token-meta">
                      #{token.id} · {token.revokedAt ? '已撤销' : token.expired ? '已过期' : '有效'}
                      {' · '}创建 {formatTime(token.createdAt)} · 过期 {formatTime(token.expiresAt)}
                      {' · '}最近使用 {formatTime(token.lastUsedAt)}
                    </span>
                    <div className="account-mcp-token-scopes">
                      {token.scopes.map((scope) => <code key={scope}>{scope}</code>)}
                    </div>
                  </div>
                  {inactive ? null : confirmRevokeId === token.id ? (
                    <div className="account-mcp-token-actions">
                      <span>确认撤销？</span>
                      <button type="button" className="is-danger" disabled={mcpBusy} onClick={() => void revokeToken(token.id)}>确认</button>
                      <button type="button" disabled={mcpBusy} onClick={() => setConfirmRevokeId(null)}>取消</button>
                    </div>
                  ) : (
                    <div className="account-mcp-token-actions">
                      <button type="button" className="is-danger" disabled={mcpBusy} onClick={() => setConfirmRevokeId(token.id)}>撤销</button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>

          <div className="account-mcp-token-list">
            <h3>人工审批队列</h3>
            {approvals.length === 0 ? <p>没有 MCP 审批请求。</p> : null}
            {approvals.slice(0, 20).map((approval) => {
              const pending = approval.status === 'pending'
              const busy = approvalBusyId === approval.id
              return (
                <article key={approval.id} className={pending ? 'account-mcp-token' : 'account-mcp-token is-inactive'}>
                  <div>
                    <strong>
                      #{approval.id} · {approval.action === 'publish:run' ? '请求发布构建' : '请求版本回滚'}
                    </strong>
                    <span className="account-mcp-token-meta">
                      凭证：{approval.tokenLabel || approval.tokenId} · {MCP_APPROVAL_LABELS[approval.status]}
                      {approval.action === 'release:rollback' ? ` · 目标：${approval.target === 'previous' ? '上一版本' : approval.target}` : ''}
                    </span>
                    <span className="account-mcp-token-meta">
                      请求 {formatTime(approval.createdAt)} · 过期 {formatTime(approval.expiresAt)}
                      {approval.decidedBy ? ` · 处理人 ${approval.decidedBy}` : ''}
                      {approval.executedAt ? ` · 执行 ${formatTime(approval.executedAt)}` : ''}
                    </span>
                  </div>
                  {pending ? confirmApprovalId === approval.id ? (
                    <div className="account-mcp-token-actions">
                      <span>确认执行？</span>
                      <button type="button" className="is-danger" disabled={busy} onClick={() => void approveApproval(approval)}>
                        {busy ? '执行中…' : '确认'}
                      </button>
                      <button type="button" disabled={busy} onClick={() => setConfirmApprovalId(null)}>取消</button>
                    </div>
                  ) : (
                    <div className="account-mcp-token-actions">
                      <button type="button" disabled={busy} onClick={() => setConfirmApprovalId(approval.id)}>批准并执行</button>
                      <button type="button" className="is-danger" disabled={busy} onClick={() => void rejectApproval(approval)}>拒绝</button>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>

          <ul className="account-mcp-tiers">
            <li><span>PUBLIC</span>公开文章搜索、列表、读取与站点信息</li>
            <li><span>AUTHOR</span>草稿读取与写入，使用独立草稿作用域凭证</li>
            <li><span>PUBLISH</span>默认拒绝，不能由 author 自动升级；发布与回滚必须人工审批</li>
          </ul>
        </div>
      </section>

      <p className="account-security-note">
        恢复方式：部署环境中的管理员用户名或密码哈希一旦变化，控制台保存的覆盖凭据会被清除，
        服务随后使用环境变量中的凭据。此机制用于在忘记密码时恢复访问。
      </p>
    </section>
  )
}
