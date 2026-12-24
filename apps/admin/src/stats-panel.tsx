import { useEffect, useState } from 'react'
import { getStats, type AdminOverview, type AdminStats } from './auth'
import { formatBytes } from './media-format'
import {
  barPercent,
  buildCategoryChart,
  buildCommentSegments,
  buildContentSegments,
  buildReadingSummary,
  buildTagSegments,
  buildTopArticles,
  formatAverage,
  formatCount,
  segmentsTotal,
  type ChartSegment,
} from './stats-model'

function DonutChart({
  segments,
  ariaLabel,
  emptyText,
}: {
  segments: ChartSegment[]
  ariaLabel: string
  emptyText: string
}) {
  const total = segmentsTotal(segments)
  const visible = segments.filter((segment) => segment.value > 0)
  const size = 148
  const center = size / 2
  const radius = 52
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="stats-donut-layout">
      <svg
        className="stats-donut"
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={total > 0
          ? `${ariaLabel}：${visible.map((segment) => `${segment.label} ${formatCount(segment.value)}`).join('，')}`
          : `${ariaLabel}：${emptyText}`}
      >
        <circle className="stats-donut-track" cx={center} cy={center} r={radius} />
        {visible.map((segment) => {
          const length = (segment.value / total) * circumference
          const gap = Math.max(0, circumference - length)
          const dashOffset = -offset
          offset += length
          return (
            <circle
              key={segment.label}
              className={`stats-donut-segment is-${segment.tone}`}
              cx={center}
              cy={center}
              r={radius}
              strokeDasharray={`${length} ${gap}`}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${center} ${center})`}
            />
          )
        })}
        <text className="stats-donut-total" x={center} y={center - 2} textAnchor="middle">{formatCount(total)}</text>
        <text className="stats-donut-caption" x={center} y={center + 14} textAnchor="middle">TOTAL</text>
      </svg>
      <ul className="stats-legend">
        {segments.map((segment) => (
          <li key={segment.label}>
            <span className={`stats-legend-dot is-${segment.tone}`} aria-hidden="true" />
            <span>{segment.label}</span>
            <strong>{formatCount(segment.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function StatsCardHeader({
  kicker,
  title,
  description,
  badge,
}: {
  kicker: string
  title: string
  description: string
  badge?: string
}) {
  return (
    <header>
      <div>
        <p className="stats-card-kicker">{kicker}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {badge ? <span className="stats-card-badge">{badge}</span> : null}
    </header>
  )
}

export function StatsPanel({ overview = null }: { overview?: AdminOverview | null }) {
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

  const summary = stats ? buildReadingSummary(stats) : null
  const top = stats ? buildTopArticles(stats.articles, 8) : null
  const categories = stats ? buildCategoryChart(stats.categories, 8) : null
  const contentSegments = buildContentSegments(overview)
  const commentSegments = buildCommentSegments(overview)
  const tagSegments = stats ? buildTagSegments(stats.tags, 5) : []
  const topArticleTitle = summary?.topArticle?.title ?? summary?.topArticle?.slug ?? '暂无文章'

  return (
    <section className="stats-panel" aria-label="阅读与站点统计">
      <div className="publish-heading">
        <strong>阅读与站点统计</strong>
        <span>
          {stats
            ? `${formatCount(stats.totalViews)} 次累计阅读 / ${formatCount(stats.publicArticleCount)} 篇文章`
            : '加载中…'}
        </span>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!stats && !error ? <p className="stats-loading">正在加载统计数据…</p> : null}
      {stats && summary && top && categories ? (
        <div className="stats-content">
          <div className="stats-metrics">
            <div className="stats-metric">
              <span>累计阅读</span>
              <strong>{formatCount(summary.totalViews)}</strong>
              <small>{summary.trackedArticles} 篇有阅读记录</small>
            </div>
            <div className="stats-metric">
              <span>公开文章</span>
              <strong>{formatCount(summary.publicArticleCount)}</strong>
              <small>{summary.categoryCount} 个分类</small>
            </div>
            <div className="stats-metric">
              <span>篇均阅读</span>
              <strong>{formatAverage(summary.averageViews)}</strong>
              <small>累计阅读 / 公开文章</small>
            </div>
            <div className="stats-metric">
              <span>最高单篇</span>
              <strong>{formatCount(summary.topArticle?.views ?? 0)}</strong>
              <small title={topArticleTitle}>{topArticleTitle}</small>
            </div>
          </div>

          <div className="stats-chart-grid">
            <article className="stats-card stats-card--wide">
              <StatsCardHeader
                kicker="01 / READING"
                title="文章阅读排行"
                description="按累计阅读量排序，展示阅读最多的内容"
                badge={`TOP ${top.visible.length}`}
              />
              {top.visible.length > 0 && top.maxViews > 0 ? (
                <div className="stats-card-body">
                  <ol className="stats-bar-list">
                    {top.visible.map((article, index) => {
                      const title = article.title ?? '文章已删除或仅存阅读记录'
                      const percent = barPercent(article.views, top.maxViews)
                      return (
                        <li
                          key={article.slug}
                          className="stats-bar-row"
                          title={`${title}：${formatCount(article.views)} 次阅读`}
                        >
                          <span className="stats-bar-rank">{String(index + 1).padStart(2, '0')}</span>
                          <span className="stats-bar-label">
                            <strong>{title}</strong>
                            <small>{article.category ?? '未分类'} · {article.slug}</small>
                          </span>
                          <span className="stats-bar-track" aria-hidden="true">
                            <span className="stats-bar-fill" style={{ width: `${percent}%` }} />
                          </span>
                          <span className="stats-bar-value">{formatCount(article.views)}</span>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              ) : (
                <p className="stats-empty">暂无阅读计数；文章开始被浏览后会在此显示排行。</p>
              )}
              {top.hiddenCount > 0 ? (
                <p className="stats-card-foot">另有 {formatCount(top.hiddenCount)} 篇有阅读记录的文章未进入前 {top.visible.length}，可在下方明细查看。</p>
              ) : null}
            </article>

            <article className="stats-card">
              <StatsCardHeader
                kicker="02 / CONTENT"
                title="站点内容构成"
                description="公开文章、未列出文章与服务器草稿的数量占比"
                badge={overview ? `${formatCount(segmentsTotal(contentSegments))} 项` : '加载中'}
              />
              {overview ? (
                <>
                  <div className="stats-card-body stats-ring-stack">
                    <section className="stats-ring-panel" aria-label="文章状态占比">
                      <div className="stats-ring-title">
                        <h3>公开 / 非公开文章</h3>
                        <span>公开 · 未列出 · 草稿</span>
                      </div>
                      <DonutChart
                        segments={contentSegments}
                        ariaLabel="站点内容构成"
                        emptyText="暂无内容"
                      />
                    </section>
                    <section className="stats-ring-panel" aria-label="标签占比">
                      <div className="stats-ring-title">
                        <h3>标签占比</h3>
                        <span>前 5 标签 + 其他标签 · 按关联文章数</span>
                      </div>
                      {tagSegments.length > 0 ? (
                        <DonutChart
                          segments={tagSegments}
                          ariaLabel="标签占比"
                          emptyText="暂无标签"
                        />
                      ) : (
                        <p className="stats-empty">公开文章尚未设置标签。</p>
                      )}
                    </section>
                  </div>
                  <dl className="stats-facts">
                    <div>
                      <dt>分类</dt>
                      <dd>{formatCount(overview.counts.categories)}</dd>
                    </div>
                    <div>
                      <dt>标签</dt>
                      <dd>{formatCount(overview.counts.tags)}</dd>
                    </div>
                    <div>
                      <dt>媒体文件</dt>
                      <dd>
                        {formatCount(overview.media.items)}
                        <small> 公开 {formatCount(overview.media.publicItems)} / 私有 {formatCount(overview.media.privateItems)}</small>
                      </dd>
                    </div>
                    <div>
                      <dt>媒体存储</dt>
                      <dd>{formatBytes(overview.media.bytes)}</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p className="stats-empty">站点概览正在加载，内容构成图表稍后显示。</p>
              )}
            </article>

            <article className="stats-card">
              <StatsCardHeader
                kicker="03 / TAXONOMY"
                title="分类文章分布"
                description="按分类统计文章数量与累计阅读量"
                badge={`${formatCount(categories.visible.length)} 个分类`}
              />
              {categories.visible.length > 0 ? (
                <div className="stats-card-body">
                  <ul className="stats-category-list">
                    {categories.visible.map((category) => (
                      <li key={category.name} className="stats-category-row">
                        <div className="stats-category-head">
                          <strong>{category.name}</strong>
                          <span>{formatCount(category.articles)} 篇 · {formatCount(category.views)} 阅读</span>
                        </div>
                        <div className="stats-category-track" aria-hidden="true">
                          <span
                            className="stats-category-fill"
                            style={{ width: `${barPercent(category.articles, categories.maxArticles)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="stats-empty">暂无分类数据。</p>
              )}
              {categories.hiddenCount > 0 ? (
                <p className="stats-card-foot">
                  另有 {formatCount(categories.hiddenCount)} 个分类（{formatCount(categories.hiddenArticles)} 篇文章）未显示。
                </p>
              ) : null}
            </article>

            <article className="stats-card">
              <StatsCardHeader
                kicker="04 / COMMENTS"
                title="评论审核状态"
                description="已通过、待审核与已拒绝评论的分布"
                badge={overview ? `${formatCount(segmentsTotal(commentSegments))} 条` : '加载中'}
              />
              {overview ? (
                <div className="stats-card-body">
                  <DonutChart
                    segments={commentSegments}
                    ariaLabel="评论审核状态"
                    emptyText="暂无评论"
                  />
                </div>
              ) : (
                <p className="stats-empty">站点概览正在加载，评论状态图表稍后显示。</p>
              )}
            </article>
          </div>

          <section className="stats-card stats-detail-card" aria-label="全部文章明细">
            <StatsCardHeader
              kicker="DETAIL"
              title="全部文章明细"
              description="包含所有公开目录文章与历史聚合阅读记录"
              badge={`${formatCount(stats.articles.length)} 行`}
            />
            <div className="table-scroll">
              <table className="stats-table">
                <thead>
                  <tr><th>文章</th><th>slug</th><th>累计阅读</th><th>最近阅读</th></tr>
                </thead>
                <tbody>
                  {stats.articles.map((article) => (
                    <tr key={article.slug}>
                      <td>{article.title ?? '文章已删除或仅存阅读记录'}</td>
                      <td>{article.slug}</td>
                      <td>{formatCount(article.views)}</td>
                      <td>{article.updatedAt ? new Date(article.updatedAt).toLocaleString('zh-CN') : '无'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
      <p className="publish-note">仅展示聚合计数；不持久化 IP、User-Agent 或任何单访客记录。统计失败不影响公开阅读。</p>
    </section>
  )
}
