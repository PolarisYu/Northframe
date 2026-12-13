import { useEffect, useMemo, useState } from 'react'
import { ApiError, fetchAdminPosts, type AdminPostSummary } from './auth'

const SORTS = [
  { id: 'updated', label: '最近更新' },
  { id: 'published', label: '发布时间' },
  { id: 'views', label: '阅读量' },
] as const

type SortId = (typeof SORTS)[number]['id']

function formatDate(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(value))
}

function matches(post: AdminPostSummary, query: string) {
  if (!query) return true
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [post.title, post.slug, post.summary, post.category, ...post.tags]
    .some((field) => field.toLowerCase().includes(needle))
}

export function PostsPanel() {
  const [posts, setPosts] = useState<AdminPostSummary[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<SortId>('updated')

  async function load() {
    setError('')
    try {
      setPosts(await fetchAdminPosts())
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setError('会话已过期，请重新登录。')
        return
      }
      setError(reason instanceof Error ? reason.message : '无法读取文章列表')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const categories = useMemo(
    () => [...new Set((posts ?? []).map((post) => post.category))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [posts],
  )

  const visible = useMemo(() => {
    const filtered = (posts ?? [])
      .filter((post) => category === 'all' || post.category === category)
      .filter((post) => matches(post, query))
    const byDate = (post: AdminPostSummary) => Date.parse(post.updatedAt ?? post.publishedAt)
    return filtered.sort((a, b) => {
      if (sort === 'views') return b.views - a.views
      if (sort === 'published') return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      return byDate(b) - byDate(a)
    })
  }, [posts, category, query, sort])

  return (
    <section className="console-main posts-panel">
      <header className="posts-heading">
        <div>
          <p className="eyebrow">ARTICLES / PUBLIC CONTENT</p>
          <h1>文章</h1>
        </div>
        <span className="posts-count">
          {visible.length} / {posts?.length ?? 0}
        </span>
      </header>
      <p className="posts-note">只读列表。原地编辑、修订历史与下线操作在下一阶段接入。</p>

      <div className="posts-toolbar">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索标题、slug、标签…"
          aria-label="搜索文章"
        />
        <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="按分类筛选">
          <option value="all">全部分类</option>
          {categories.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value as SortId)} aria-label="排序方式">
          {SORTS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <button type="button" onClick={() => void load()}>刷新</button>
      </div>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!posts && !error ? <p className="panel-note">正在读取文章清单…</p> : null}
      {posts && visible.length === 0 ? <p className="panel-note">没有匹配的文章。</p> : null}

      <ol className="post-list">
        {visible.map((post) => (
          <li key={post.slug} className="post-entry">
            {post.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="post-entry-cover" src={post.cover} alt="" loading="lazy" decoding="async" />
            ) : (
              <span className="post-entry-cover is-empty" aria-hidden="true" />
            )}
            <div className="post-entry-body">
              <h2>
                <a href={`/post/${post.slug}/`} target="_blank" rel="noreferrer">{post.title}</a>
              </h2>
              <p className="post-entry-summary">{post.summary}</p>
              <p className="post-entry-meta">
                <span>{post.category}</span>
                {post.tags.slice(0, 4).map((tag) => <span key={tag}>#{tag}</span>)}
                <span>{post.template}</span>
                <span>更新 {formatDate(post.updatedAt ?? post.publishedAt)}</span>
              </p>
            </div>
            <div className="post-entry-side">
              {post.top > 0 ? <span className="post-badge is-accent">置顶 {post.top}</span> : null}
              {post.visibility !== 'public' ? <span className="post-badge">{post.visibility}</span> : null}
              <span>{post.views} 次阅读</span>
              <a href={`/post/${post.slug}/`} target="_blank" rel="noreferrer">线上页面 ↗</a>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
