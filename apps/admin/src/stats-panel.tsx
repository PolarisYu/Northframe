import { useEffect, useState } from 'react'
import { getStats, type AdminStats } from './auth'

export function StatsPanel() {
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getStats().then((value) => {
      if (active) setStats(value)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : '无法加载统计')
    })
    return () => { active = false }
  }, [])

  return (
    <section className="stats-panel" aria-label="阅读统计">
      <div className="publish-heading">
        <strong>阅读统计</strong>
        <span>{stats ? `${stats.totalViews} 次累计阅读 / ${stats.publicArticleCount} 篇公开文章` : '加载中'}</span>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {stats ? (
        <div className="table-scroll">
          <table className="stats-table">
            <thead>
              <tr><th>文章</th><th>slug</th><th>累计阅读</th><th>最近阅读</th></tr>
            </thead>
            <tbody>
              {stats.articles.map((article) => (
                <tr key={article.slug}>
                  <td>{article.title ?? '—（无公开文章记录）'}</td>
                  <td>{article.slug}</td>
                  <td>{article.views}</td>
                  <td>{article.updatedAt ? new Date(article.updatedAt).toLocaleString('zh-CN') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="publish-note">仅聚合计数；不持久化 IP、User-Agent 或任何单访客记录。统计失败不影响公开阅读。</p>
    </section>
  )
}
