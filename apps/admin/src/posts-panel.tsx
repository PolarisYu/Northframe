import { useEffect, useMemo, useState } from 'react'
import { parse } from 'yaml'
import {
  ApiError,
  fetchAdminPosts,
  getAdminArticle,
  putDraft,
  trashAdminArticle,
  unpublishAdminArticle,
  type AdminPostSummary,
} from './auth'
import { composeDocument, fieldsFromMetadata, splitDocument } from './article-document'
import { publicPostUrl } from './public-url'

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

export function PostsPanel({
  csrfToken,
  publicOrigin,
  onOpen,
}: {
  csrfToken: string
  publicOrigin: string | null
  onOpen: (slug: string) => void
}) {
  const [posts, setPosts] = useState<AdminPostSummary[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<SortId>('updated')
  const [confirming, setConfirming] = useState<{ slug: string; kind: 'unpublish' | 'trash' } | null>(null)
  const [duplicateFor, setDuplicateFor] = useState<AdminPostSummary | null>(null)
  const [duplicateSlug, setDuplicateSlug] = useState('')
  const [busySlug, setBusySlug] = useState('')
  const [notice, setNotice] = useState('')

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

  function beginDuplicate(post: AdminPostSummary) {
    setDuplicateFor(post)
    setDuplicateSlug(`${post.slug}-copy`)
    setConfirming(null)
    setError('')
    setNotice('')
  }

  async function duplicate(slug: string) {
    const target = duplicateSlug.trim()
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(target)) {
      setError('slug 只能使用小写字母、数字和连字符。')
      return
    }
    if (target === slug) {
      setError('新 slug 不能与原文章相同。')
      return
    }
    setBusySlug(slug)
    setError('')
    setNotice('')
    try {
      const article = await getAdminArticle(slug)
      const parts = splitDocument(article.content)
      if (!parts) throw new Error('文章缺少 front matter')
      const metadata = parse(parts.front) as Record<string, unknown>
      const fields = fieldsFromMetadata(metadata, slug)
      fields.slug = target
      fields.title = `${fields.title}（副本）`
      await putDraft(target, composeDocument(fields, parts.body), null, csrfToken)
      setDuplicateFor(null)
      setNotice(`已创建草稿 ${target}，可在 Editor Lab 继续编辑。`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '复制失败')
    } finally {
      setBusySlug('')
    }
  }

  async function runAction(slug: string, kind: 'unpublish' | 'trash') {
    setBusySlug(slug)
    setError('')
    try {
      if (kind === 'unpublish') {
        await unpublishAdminArticle(slug, csrfToken)
      } else {
        // The delete route needs the current digest; read it first.
        const article = await getAdminArticle(slug)
        await trashAdminArticle(slug, article.digest, csrfToken)
      }
      setConfirming(null)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作失败')
    } finally {
      setBusySlug('')
    }
  }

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
      <p className="posts-note">原地编辑会先保存一份修订快照；下线转入草稿，删除移入 content/trash。</p>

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
      {notice ? (
        <p className="panel-note" role="status">
          {notice}
          {' '}
          <button type="button" onClick={() => { window.location.hash = '/editor' }}>打开 Editor Lab</button>
        </p>
      ) : null}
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
                {publicPostUrl(publicOrigin, post.slug) ? (
                  <a href={publicPostUrl(publicOrigin, post.slug)!} target="_blank" rel="noreferrer">{post.title}</a>
                ) : post.title}
              </h2>
              <p className="post-entry-summary">{post.summary}</p>
              <p className="post-entry-meta">
                <span>{post.category}</span>
                {post.tags.slice(0, 4).map((tag) => <span key={tag}>#{tag}</span>)}
                <span>{post.template}</span>
                <span>更新 {formatDate(post.updatedAt ?? post.publishedAt)}</span>
              </p>
              <div className="post-entry-actions">
                <button type="button" onClick={() => onOpen(post.slug)}>编辑</button>
                <button type="button" onClick={() => beginDuplicate(post)} disabled={busySlug === post.slug}>复制</button>
                {confirming?.slug === post.slug && confirming.kind === 'unpublish' ? (
                  <>
                    <button type="button" onClick={() => void runAction(post.slug, 'unpublish')} disabled={busySlug === post.slug}>确认下线</button>
                    <button type="button" onClick={() => setConfirming(null)}>取消</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirming({ slug: post.slug, kind: 'unpublish' })}>下线</button>
                )}
                {confirming?.slug === post.slug && confirming.kind === 'trash' ? (
                  <>
                    <button type="button" onClick={() => void runAction(post.slug, 'trash')} disabled={busySlug === post.slug}>确认删除</button>
                    <button type="button" onClick={() => setConfirming(null)}>取消</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirming({ slug: post.slug, kind: 'trash' })}>删除</button>
                )}
              </div>
              {duplicateFor?.slug === post.slug ? (
                <form
                  className="post-duplicate-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void duplicate(post.slug)
                  }}
                >
                  <label>
                    <span>新草稿 slug</span>
                    <input
                      value={duplicateSlug}
                      autoFocus
                      maxLength={80}
                      pattern="[a-z0-9][a-z0-9-]*"
                      onChange={(event) => setDuplicateSlug(event.target.value)}
                    />
                  </label>
                  <button type="submit" className="is-primary" disabled={busySlug === post.slug}>
                    {busySlug === post.slug ? '复制中…' : '创建草稿'}
                  </button>
                  <button type="button" onClick={() => setDuplicateFor(null)}>取消</button>
                </form>
              ) : null}
            </div>
            <div className="post-entry-side">
              {post.top > 0 ? <span className="post-badge is-accent">置顶 {post.top}</span> : null}
              {post.visibility !== 'public' ? <span className="post-badge">{post.visibility}</span> : null}
              <span>{post.views} 次阅读</span>
              {publicPostUrl(publicOrigin, post.slug) ? (
                <a href={publicPostUrl(publicOrigin, post.slug)!} target="_blank" rel="noreferrer">线上页面 ↗</a>
              ) : (
                <span>线上页面 ↗</span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
