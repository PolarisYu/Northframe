import { useCallback, useEffect, useState } from 'react'
import { fetchAudit, type AuditEntry } from './auth'

export function AuditPanel() {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [total, setTotal] = useState(0)
  const [action, setAction] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchAudit({ action: action.trim() || undefined, limit: 200 })
      setEntries(result.entries)
      setTotal(result.total)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取审计日志')
    } finally {
      setLoading(false)
    }
  }, [action])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="console-main audit-page">
      <header className="comments-head">
        <div>
          <p className="eyebrow">AUDIT / MUTATIONS</p>
          <h1>审计日志</h1>
          <p>记录管理员变更的 actor、action、target 与时间；不保存请求正文、密码或媒体内容。</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading}>刷新</button>
      </header>

      <div className="audit-toolbar">
        <input
          value={action}
          onChange={(event) => setAction(event.target.value)}
          placeholder="按 action 筛选，例如 article. 或 publish."
          aria-label="按 action 筛选"
        />
        <span>{loading ? '读取中…' : `${total} 条记录${total > entries.length ? ` · 显示最近 ${entries.length} 条` : ''}`}</span>
      </div>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!loading && entries.length === 0 ? <p className="panel-note">没有匹配的审计记录。</p> : null}

      <div className="audit-list">
        {entries.map((entry) => (
          <div key={entry.id} className="audit-row">
            <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('zh-CN')}</time>
            <strong>{entry.actor}</strong>
            <code>{entry.action}</code>
            <span title={entry.target}>{entry.target}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
