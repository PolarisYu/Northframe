import { useEffect, useState } from 'react'
import { getPublishStatus, rollbackPublish, startPublishBuild, type PublishStatus } from './auth'

function releaseLabel(release: PublishStatus['current']) {
  if (!release) return '—'
  return `${release.id} · ${release.files} 文件 · ${new Date(release.builtAt).toLocaleString('zh-CN')}`
}

export function PublishPanel({ csrfToken }: { csrfToken: string }) {
  const [status, setStatus] = useState<PublishStatus | null>(null)
  const [error, setError] = useState('')
  const [confirmRollback, setConfirmRollback] = useState<string | null>(null)

  async function refresh() {
    try {
      setStatus(await getPublishStatus())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取发布状态')
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const building = status?.state === 'building' || status?.state === 'scanning' || status?.state === 'promoting'

  useEffect(() => {
    if (!building) return
    const timer = window.setTimeout(() => void refresh(), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  async function start() {
    setError('')
    try {
      await startPublishBuild(csrfToken)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法启动发布构建')
      await refresh()
    }
  }

  async function rollback(target = 'previous') {
    if (confirmRollback !== target) {
      setConfirmRollback(target)
      return
    }
    setConfirmRollback(null)
    setError('')
    try {
      setStatus(await rollbackPublish(csrfToken, target === 'previous' ? undefined : target))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '回滚失败')
    }
  }

  return (
    <section className="publish-panel" aria-label="站点发布">
      <div className="publish-heading">
        <strong>站点发布</strong>
        <span data-publish-state={status?.state ?? 'unknown'} aria-live="polite">{status ? status.state : '加载中'}</span>
      </div>
      <dl className="publish-releases">
        <div><dt>当前版本</dt><dd>{releaseLabel(status?.current ?? null)}</dd></div>
        <div><dt>回滚版本</dt><dd>{releaseLabel(status?.previous ?? null)}</dd></div>
        {status?.startedAt ? <div><dt>最近构建</dt><dd>{new Date(status.startedAt).toLocaleString('zh-CN')}</dd></div> : null}
      </dl>
      <div className="publish-actions">
        <button type="button" className="is-primary" onClick={() => void start()} disabled={building || !status}>
          {building ? '构建中…' : '发布站点'}
        </button>
        <button type="button" onClick={() => void rollback()} disabled={building || !status?.previous}>
          {confirmRollback === 'previous' ? '确认回滚上一版本？' : '回滚到上一版本'}
        </button>
      </div>
      {status && status.history.length > 0 ? (
        <div className="publish-history">
          <h3>历史版本</h3>
          <ul>
            {status.history.map((release) => (
              <li key={release.id}>
                <code>{release.id}</code>
                <span>{release.files} 文件 · {new Date(release.builtAt).toLocaleString('zh-CN')}</span>
                <button
                  type="button"
                  onClick={() => void rollback(release.id)}
                  disabled={building}
                >
                  {confirmRollback === release.id ? '确认回滚？' : '回滚到此版本'}
                </button>
              </li>
            ))}
          </ul>
          {confirmRollback && confirmRollback !== 'previous' ? (
            <button type="button" className="publish-history-cancel" onClick={() => setConfirmRollback(null)}>取消回滚</button>
          ) : null}
        </div>
      ) : null}
      {status?.lastError ? <p className="form-error" role="alert">最近失败：{status.lastError}</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {status && status.logTail.length > 0 ? (
        <pre className="publish-log" aria-label="构建日志尾部">{status.logTail.slice(-12).join('\n')}</pre>
      ) : null}
      <p className="publish-note">
        构建在服务器串行执行（固定参数、限时），产物经私有/草稿 canary 扫描后原子切换；失败保留当前版本。
        发布只更新 Northframe 静态产物，不触碰 VanBlog。
      </p>
    </section>
  )
}
