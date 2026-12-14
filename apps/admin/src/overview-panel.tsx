import type { AdminOverview } from './auth'
import { formatBytes } from './media-format'

const RELEASE_STATES: Record<AdminOverview['release']['state'], string> = {
  idle: '空闲',
  building: '构建中',
  scanning: '扫描中',
  promoting: '切换中',
  failed: '失败',
}

const CAPABILITIES: Array<{ key: keyof AdminOverview['capabilities']; label: string }> = [
  { key: 'editorWrite', label: '文章写入' },
  { key: 'mediaUpload', label: '媒体上传' },
  { key: 'publish', label: '发布' },
  { key: 'mcp', label: 'MCP' },
]

function shortDate(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('zh-CN')
}

function shortRelease(id: string | null | undefined, length = 12) {
  return id ? id.slice(0, length) : '—'
}

export function OverviewPanel({
  overview,
  error,
  onOpenArticle,
  onNavigate,
}: {
  overview: AdminOverview | null
  error: string
  onOpenArticle: (slug: string) => void
  onNavigate: (target: 'posts' | 'media' | 'comments' | 'settings' | 'publish' | 'account') => void
}) {
  return (
    <section className="console-main overview-page">
      <header className="overview-head">
        <div>
          <p className="eyebrow">AUTHENTICATED / WORKSPACE OVERVIEW</p>
          <h1>概览</h1>
          <p>
            {overview?.site.name ?? 'Northframe'}
            {' · '}
            {overview?.site.settingsExists ? '构建期站点设置已就绪' : '站点设置尚未创建，使用内置默认值'}
          </p>
        </div>
        <div className="overview-status">
          <span className={`overview-chip is-${overview?.release.state ?? 'idle'}`}>
            {overview ? RELEASE_STATES[overview.release.state] : '读取中'}
          </span>
          <span title={overview?.release.current?.id}>
            线上版本 {shortRelease(overview?.release.current?.id, 8)}
          </span>
        </div>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!overview ? (
        !error ? <p className="panel-note">正在汇总站点状态…</p> : null
      ) : (
        <>
          <div className="overview-metrics">
            <Metric
              label="公开文章"
              value={String(overview.counts.publicArticles)}
              hint={`${overview.counts.categories} 分类 · ${overview.counts.tags} 标签`}
              accent
              onClick={() => onNavigate('posts')}
            />
            <Metric
              label="未列出"
              value={String(overview.counts.unlistedArticles)}
              hint="生成页面但不进列表"
              onClick={() => onNavigate('posts')}
            />
            <Metric
              label="草稿"
              value={String(overview.counts.drafts)}
              hint="服务器 content/drafts"
              onClick={() => onNavigate('posts')}
            />
            <Metric
              label="媒体存储"
              value={formatBytes(overview.media.bytes)}
              hint={`${overview.media.items} 项 · 私有 ${overview.media.privateItems}`}
              onClick={() => onNavigate('media')}
            />
            <Metric
              label="累计阅读"
              value={String(overview.views.total)}
              hint={`${overview.views.trackedArticles} 篇有记录`}
              onClick={() => onNavigate('posts')}
            />
            <Metric
              label="待审核评论"
              value={String(overview.comments.pending)}
              hint={`共 ${overview.comments.total} 条评论`}
              onClick={() => onNavigate('comments')}
            />
            <Metric
              label="已通过评论"
              value={String(overview.comments.approved)}
              hint={`${overview.comments.rejected} 条已拒绝`}
              onClick={() => onNavigate('comments')}
            />
            <Metric
              label="线上版本"
              value={shortRelease(overview.release.current?.id, 8)}
              title={overview.release.current?.id}
              hint={overview.release.current
                ? `${overview.release.current.files} 文件 · ${shortDate(overview.release.current.builtAt)}`
                : '尚未发布'}
              onClick={() => onNavigate('publish')}
            />
          </div>

          <div className="overview-columns">
            <section className="overview-card overview-recent">
              <header>
                <div>
                  <h2>最近更新</h2>
                  <p>按源码中的更新时间排序</p>
                </div>
                <button type="button" onClick={() => onNavigate('posts')}>全部文章</button>
              </header>
              {overview.recentPosts.length === 0 ? (
                <p className="panel-note">还没有公开文章。</p>
              ) : (
                <div className="overview-post-list">
                  {overview.recentPosts.map((post) => (
                    <button key={post.slug} type="button" onClick={() => onOpenArticle(post.slug)}>
                      <span className="overview-post-title">{post.title}</span>
                      <span className="overview-post-meta">
                        {post.category} · {shortDate(post.updatedAt)} · {post.views} 次阅读
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <div className="overview-side">
              <section className="overview-card">
                <header>
                  <div>
                    <h2>发布与站点</h2>
                    <p>静态产物、设置与回滚状态</p>
                  </div>
                  <button type="button" onClick={() => onNavigate('publish')}>发布</button>
                </header>
                <dl className="overview-facts">
                  <div><dt>当前版本</dt><dd>{shortRelease(overview.release.current?.id)}</dd></div>
                  <div><dt>回滚版本</dt><dd>{shortRelease(overview.release.previous?.id)}</dd></div>
                  <div><dt>最近构建</dt><dd>{shortDate(overview.release.startedAt)}</dd></div>
                  <div><dt>站点设置</dt><dd>{overview.site.settingsExists ? 'site.yaml' : '内置默认值'}</dd></div>
                </dl>
                {overview.release.lastError ? (
                  <p className="overview-alert">最近失败：{overview.release.lastError}</p>
                ) : null}
                <div className="overview-card-actions">
                  <button type="button" onClick={() => onNavigate('settings')}>站点设置</button>
                  <button type="button" onClick={() => onNavigate('publish')}>查看发布日志</button>
                </div>
              </section>

              <section className="overview-card">
                <header>
                  <div>
                    <h2>账户与接口</h2>
                    <p>管理员凭据与 MCP 准备状态</p>
                  </div>
                  <button type="button" onClick={() => onNavigate('account')}>用户设置</button>
                </header>
                <dl className="overview-facts">
                  <div><dt>当前管理员</dt><dd>{overview.account.username}</dd></div>
                  <div><dt>凭据来源</dt><dd>{overview.account.source === 'database' ? '控制台设置' : '环境变量'}</dd></div>
                  <div><dt>MCP 接口</dt><dd>未启用 · 设计阶段</dd></div>
                </dl>
                <div className="overview-card-actions">
                  <button type="button" onClick={() => onNavigate('account')}>用户名与密码</button>
                </div>
              </section>
            </div>
          </div>

          <section className="overview-card overview-capabilities">
            <header>
              <div>
                <h2>能力状态</h2>
                <p>服务端当前开放的能力；MCP 仍保持关闭</p>
              </div>
            </header>
            <div className="overview-capability-list">
              {CAPABILITIES.map((capability) => (
                <span
                  key={capability.key}
                  className={overview.capabilities[capability.key] ? 'is-enabled' : ''}
                >
                  {capability.label} · {overview.capabilities[capability.key] ? '已启用' : '未启用'}
                </span>
              ))}
            </div>
          </section>
        </>
      )}
    </section>
  )
}

function Metric({
  label,
  value,
  hint,
  title,
  accent = false,
  onClick,
}: {
  label: string
  value: string
  hint: string
  title?: string | undefined
  accent?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={accent ? 'overview-metric is-accent' : 'overview-metric'}
      title={title}
      onClick={onClick}
    >
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </button>
  )
}
