import { useEffect, useState, type FormEvent } from 'react'
import { getAdminAccount, updateAdminAccount, type AdminAccount } from './auth'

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

  return (
    <section className="console-main account-page">
      <header className="account-head">
        <div>
          <p className="eyebrow">ACCOUNT / LOCAL ADMINISTRATOR</p>
          <h1>用户设置</h1>
          <p>管理控制台登录凭据，并查看后续 MCP 接口的准备状态。</p>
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
        <header><span>02</span><div><h2>MCP 接口</h2><p>为后续自动化客户端准备的独立接口，当前尚未启用。</p></div></header>
        <div className="account-mcp">
          <div className="account-mcp-status">
            <span className="overview-chip">设计阶段</span>
            <strong>未启用</strong>
            <p>不会复用管理员密码、Session 或 CSRF Token。启用前需要独立的 bearer 凭证、作用域与撤销机制。</p>
          </div>
          <ul>
            <li><span>PUBLIC</span>公开文章搜索、列表、读取与站点信息</li>
            <li><span>AUTHOR</span>草稿读取与写入，需要独立 author 凭证</li>
            <li><span>PUBLISH</span>默认拒绝，不能由 author 自动升级</li>
          </ul>
          <div className="account-mcp-actions">
            <button type="button" disabled>生成 MCP 凭证（尚未开放）</button>
            <small>启用前请阅读 docs/MCP.md 的协议、限流与提示注入边界。</small>
          </div>
        </div>
      </section>

      <p className="account-security-note">
        恢复方式：部署环境中的管理员用户名或密码哈希一旦变化，控制台保存的覆盖凭据会被清除，
        服务随后使用环境变量中的凭据。此机制用于在忘记密码时恢复访问。
      </p>
    </section>
  )
}
