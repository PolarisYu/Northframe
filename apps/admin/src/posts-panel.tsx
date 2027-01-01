import { useEffect, useMemo, useState } from 'react'
import { parse } from 'yaml'
import {
  ApiError,
  DraftSaveConflict,
  deleteDraft,
  fetchAdminPosts,
  getAdminArticle,
  getDraft,
  listDrafts,
  putDraft,
  trashAdminArticle,
  unpublishAdminArticle,
  type AdminPostSummary,
  type DraftSummary,
} from './auth'
import { composeDocument, fieldsFromMetadata, splitDocument, starterDraftDocument } from './article-document'
import { publicPostUrl } from './public-url'
import { useToast } from './toast'

const SORTS = [
  { id: 'updated', label: '最近更新' },
  { id: 'published', label: '发布时间' },
  { id: 'views', label: '阅读量' },
] as const

const TABS = [
  { id: 'published', label: '已发布' },
  { id: 'drafts', label: '草稿' },
  { id: 'all', label: '全部' },
] as const

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
const TAB_STORAGE_KEY = 'northframe-posts-tab'

type SortId = (typeof SORTS)[number]['id']
type TabId = (typeof TABS)[number]['id']

function readStoredTab(): TabId {
  try {
    const value = window.localStorage.getItem(TAB_STORAGE_KEY)
    if (TABS.some((tab) => tab.id === value)) return value as TabId
  } catch {
    // Storage may be blocked by browser privacy settings.
  }
  return 'published'
}

function storeTab(tab: TabId) {
  try {
    window.localStorage.setItem(TAB_STORAGE_KEY, tab)
  } catch {
    // Ignore storage failures; the tab still works for this page view.
  }
}

function formatDate(value: string | null) {
  if (!value) return '—'
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(parsed))
}

function matches(post: AdminPostSummary, query: string) {
  if (!query) return true
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [post.title, post.slug, post.summary, post.category, ...post.tags]
    .some((field) => field.toLowerCase().includes(needle))
}

function matchesDraft(draft: DraftSummary, query: string) {
  if (!query) return true
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [draft.title ?? '', draft.slug].some((field) => field.toLowerCase().includes(needle))
}

type MergedItem =
  | { kind: 'post'; at: number; post: AdminPostSummary }
  | { kind: 'draft'; at: number; draft: DraftSummary }

export function PostsPanel({
  csrfToken,
  publicOrigin,
  onOpen,
  onOpenDraft,
}: {
  csrfToken: string
  publicOrigin: string | null
  onOpen: (slug: string) => void
  onOpenDraft: (slug: string) => void
}) {
  const toast = useToast()
  const [posts, setPosts] = useState<AdminPostSummary[] | null>(null)
  const [drafts, setDrafts] = useState<DraftSummary[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<TabId>(readStoredTab)
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<SortId>('updated')
  const [confirming, setConfirming] = useState<{ slug: string; kind: 'unpublish' | 'trash' } | null>(null)
  const [confirmingDraft, setConfirmingDraft] = useState<string | null>(null)
  const [duplicateFor, setDuplicateFor] = useState<AdminPostSummary | null>(null)
  const [duplicateSlug, setDuplicateSlug] = useState('')
  const [busySlug, setBusySlug] = useState('')
  const [creating, setCreating] = useState(false)
  const [newSlug, setNewSlug] = useState('')
  const [creatingBusy, setCreatingBusy] = useState(false)

  async function load() {
    setError('')
    try {
      const [nextPosts, nextDrafts] = await Promise.all([fetchAdminPosts(), listDrafts()])
      setPosts(nextPosts)
      setDrafts(nextDrafts)
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setError('会话已过期，请重新登录。')
        return
      }
      setError(reason instanceof Error ? reason.message : '无法读取文章与草稿列表')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const categories = useMemo(
    () => [...new Set((posts ?? []).map((post) => post.category))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [posts],
  )

  const visiblePosts = useMemo(() => {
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

  const visibleDrafts = useMemo(() => {
    return (drafts ?? [])
      .filter((draft) => matchesDraft(draft, query))
      .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt))
  }, [drafts, query])

  const merged = useMemo<MergedItem[]>(() => {
    if (tab !== 'all') return []
    const items: MergedItem[] = []
    for (const post of (posts ?? []).filter((item) => matches(item, query))) {
      items.push({ kind: 'post', at: Date.parse(post.updatedAt ?? post.publishedAt) || 0, post })
    }
    for (const draft of (drafts ?? []).filter((item) => matchesDraft(item, query))) {
      items.push({ kind: 'draft', at: Date.parse(draft.modifiedAt) || 0, draft })
    }
    return items.sort((a, b) => b.at - a.at)
  }, [tab, posts, drafts, query])

  const visibleCount = tab === 'published' ? visiblePosts.length : tab === 'drafts' ? visibleDrafts.length : merged.length
  const totalCount = tab === 'published'
    ? posts?.length ?? 0
    : tab === 'drafts'
      ? drafts?.length ?? 0
      : (posts?.length ?? 0) + (drafts?.length ?? 0)

  function switchTab(next: TabId) {
    setTab(next)
    storeTab(next)
    setConfirming(null)
    setConfirmingDraft(null)
  }

  function beginCreate() {
    setCreating(true)
    setNewSlug('')
    setDuplicateFor(null)
    setError('')
  }

  async function createArticle() {
    const slug = newSlug.trim()
    if (!SLUG_PATTERN.test(slug)) {
      setError('slug 只能以小写字母或数字开头，只含小写字母、数字和连字符，最长 80。')
      return
    }
    if ((posts ?? []).some((post) => post.slug === slug) || (drafts ?? []).some((draft) => draft.slug === slug)) {
      setError('该 slug 已存在文章或草稿，请更换。')
      return
    }
    setCreatingBusy(true)
    setError('')
    try {
      await putDraft(slug, starterDraftDocument(slug), null, csrfToken)
      setCreating(false)
      setNewSlug('')
      toast.success({ title: '草稿已创建', message: `正在打开草稿 ${slug}…` })
      onOpenDraft(slug)
    } catch (reason) {
      const message = reason instanceof DraftSaveConflict
        ? '同名草稿已存在，请更换 slug。'
        : reason instanceof Error ? reason.message : '无法创建文章草稿'
      setError(message)
      toast.error({ title: '创建草稿失败', message })
    } finally {
      setCreatingBusy(false)
    }
  }

  function beginDuplicate(post: AdminPostSummary) {
    setDuplicateFor(post)
    setDuplicateSlug(`${post.slug}-copy`)
    setConfirming(null)
    setError('')
  }

  async function duplicate(slug: string) {
    const target = duplicateSlug.trim()
    if (!SLUG_PATTERN.test(target)) {
      setError('slug 只能使用小写字母、数字和连字符。')
      return
    }
    if (target === slug) {
      setError('新 slug 不能与原文章相同。')
      return
    }
    setBusySlug(slug)
    setError('')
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
      toast.success({ title: '草稿已复制', message: `正在打开 ${target}…` })
      onOpenDraft(target)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '复制失败'
      setError(message)
      toast.error({ title: '复制失败', message })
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
      if (kind === 'unpublish') {
        toast.success({
          title: '文章已下线',
          message: `已下线 ${slug}，转入草稿。`,
          actions: [{ label: '继续编辑草稿', onClick: () => onOpenDraft(slug) }],
        })
      } else {
        toast.success({ title: '文章已移入回收目录', message: slug })
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '操作失败'
      setError(message)
      toast.error({ title: '操作失败', message })
    } finally {
      setBusySlug('')
    }
  }

  async function removeDraft(slug: string) {
    setBusySlug(slug)
    setError('')
    try {
      const draft = await getDraft(slug)
      await deleteDraft(slug, draft.digest, csrfToken)
      setConfirmingDraft(null)
      await load()
      toast.success({ title: '草稿已删除', message: slug })
    } catch (reason) {
      setConfirmingDraft(null)
      const message = reason instanceof ApiError && reason.status === 409
        ? '删除被拒绝：服务器上的草稿已变化，请刷新后重试。'
        : reason instanceof Error ? reason.message : '删除草稿失败'
      setError(message)
      toast.error({ title: '删除草稿失败', message })
    } finally {
      setBusySlug('')
    }
  }

  function renderPostRow(post: AdminPostSummary) {
    return (
      <li key={`post-${post.slug}`} className="post-entry">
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
                {busySlug === post.slug ? '复制中…' : '创建草稿并编辑'}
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
    )
  }

  function renderDraftRow(draft: DraftSummary) {
    return (
      <li key={`draft-${draft.slug}`} className="post-entry is-draft">
        <span className="post-entry-cover is-empty" aria-hidden="true" />
        <div className="post-entry-body">
          <h2>{draft.title || draft.slug}</h2>
          <p className="post-entry-summary">草稿 · {draft.slug}</p>
          <p className="post-entry-meta">
            <span>草稿</span>
            <span>更新 {formatDate(draft.modifiedAt)}</span>
            <span>{Math.max(1, Math.round(draft.bytes / 1024))} KB</span>
          </p>
          <div className="post-entry-actions">
            <button type="button" onClick={() => onOpenDraft(draft.slug)}>继续编辑</button>
            {confirmingDraft === draft.slug ? (
              <>
                <button type="button" onClick={() => void removeDraft(draft.slug)} disabled={busySlug === draft.slug}>
                  {busySlug === draft.slug ? '删除中…' : '确认删除'}
                </button>
                <button type="button" onClick={() => setConfirmingDraft(null)}>取消</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmingDraft(draft.slug)}>删除</button>
            )}
          </div>
        </div>
        <div className="post-entry-side">
          <span className="post-badge is-draft">草稿</span>
          <span>未发布</span>
        </div>
      </li>
    )
  }

  const loading = !posts && !drafts && !error

  return (
    <section className="console-main posts-panel">
      <header className="posts-heading">
        <div>
          <p className="eyebrow">ARTICLES / PUBLIC CONTENT</p>
          <h1>文章</h1>
        </div>
        <div className="posts-heading-actions">
          <button type="button" className="is-primary" onClick={beginCreate} disabled={creating}>
            新建文章
          </button>
          <span className="posts-count">
            {visibleCount} / {totalCount}
          </span>
        </div>
      </header>
      <p className="posts-note">
        新建文章会先创建服务器草稿；草稿可继续编辑，再转为公开或私密。已发布文章的原地编辑会先保存一份修订快照。
      </p>

      {creating ? (
        <form
          className="post-duplicate-form post-create-form"
          onSubmit={(event) => {
            event.preventDefault()
            void createArticle()
          }}
        >
          <label>
            <span>新文章 slug（同时创建服务器草稿）</span>
            <input
              value={newSlug}
              autoFocus
              maxLength={80}
              placeholder="new-article-slug"
              pattern="[a-z0-9][a-z0-9-]*"
              spellCheck={false}
              onChange={(event) => setNewSlug(event.target.value)}
            />
          </label>
          <button type="submit" className="is-primary" disabled={creatingBusy}>
            {creatingBusy ? '创建中…' : '创建草稿并编辑'}
          </button>
          <button type="button" onClick={() => { setCreating(false); setNewSlug('') }} disabled={creatingBusy}>
            取消
          </button>
        </form>
      ) : null}

      <div className="posts-tabs" role="tablist" aria-label="文章与草稿">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => switchTab(item.id)}
          >
            {item.label} ({(item.id === 'published' ? posts?.length : item.id === 'drafts' ? drafts?.length : (posts?.length ?? 0) + (drafts?.length ?? 0)) ?? 0})
          </button>
        ))}
      </div>

      <div className="posts-toolbar">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tab === 'published' ? '搜索标题、slug、标签…' : tab === 'drafts' ? '搜索草稿标题、slug…' : '搜索已发布文章与草稿…'}
          aria-label="搜索文章与草稿"
        />
        {tab === 'published' ? (
          <>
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
          </>
        ) : null}
        <button type="button" onClick={() => void load()}>刷新</button>
      </div>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {loading ? <p className="panel-note">正在读取文章与草稿清单…</p> : null}

      <ol className="post-list">
        {tab === 'published'
          ? visiblePosts.map(renderPostRow)
          : tab === 'drafts'
            ? visibleDrafts.map(renderDraftRow)
            : merged.map((item) => item.kind === 'post' ? renderPostRow(item.post) : renderDraftRow(item.draft))}
      </ol>
      {!loading && visibleCount === 0 ? (
        <p className="panel-note">
          {tab === 'drafts' ? '还没有草稿。点击「新建文章」即可创建第一篇草稿。' : '没有匹配的文章。'}
        </p>
      ) : null}
    </section>
  )
}
