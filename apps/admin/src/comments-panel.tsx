import { useCallback, useEffect, useState } from 'react'
import {
  bulkUpdateComments,
  fetchAdminComments,
  fetchAdminPosts,
  fetchCommentBlocklist,
  saveCommentBlocklist,
  updateCommentStatus,
  type AdminComment,
  type AdminPostSummary,
  type CommentCounts,
  type CommentStatus,
} from './auth'
import { safeCommentWebsite } from './safe-url'
import { useToast } from './toast'

const TABS: Array<{ id: CommentStatus | 'all'; label: string }> = [
  { id: 'pending', label: '待审核' },
  { id: 'approved', label: '已通过' },
  { id: 'rejected', label: '已拒绝' },
  { id: 'all', label: '全部' },
]

const STATUS_LABELS: Record<CommentStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
}

export function CommentsPanel({
  csrfToken,
  onOpenArticle,
}: {
  csrfToken: string
  onOpenArticle: (slug: string) => void
}) {
  const toast = useToast()
  const [status, setStatus] = useState<CommentStatus | 'all'>('pending')
  const [pageFilter, setPageFilter] = useState('')
  const [posts, setPosts] = useState<AdminPostSummary[]>([])
  const [comments, setComments] = useState<AdminComment[]>([])
  const [counts, setCounts] = useState<CommentCounts>({ pending: 0, approved: 0, rejected: 0, total: 0 })
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [blocklist, setBlocklist] = useState('')
  const [savedBlocklist, setSavedBlocklist] = useState('')
  const [blocklistBusy, setBlocklistBusy] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [bulkConfirm, setBulkConfirm] = useState<'approve' | 'reject' | 'delete' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchAdminComments({
        status,
        ...(pageFilter ? { page: pageFilter } : {}),
        limit: 200,
      })
      setComments(result.comments)
      setCounts(result.counts)
      setTotal(result.total)
      setSelected((current) => new Set([...current].filter((id) => result.comments.some((comment) => comment.id === id))))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取评论')
    } finally {
      setLoading(false)
    }
  }, [status, pageFilter])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    Promise.all([fetchAdminPosts(), fetchCommentBlocklist()]).then(([nextPosts, terms]) => {
      if (!active) return
      setPosts(nextPosts)
      setBlocklist(terms.join('\n'))
      setSavedBlocklist(terms.join('\n'))
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  async function changeStatus(id: number, next: CommentStatus) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await updateCommentStatus(id, next, csrfToken)
      toast.success({ title: '评论状态已更新', message: `评论 #${id} 已标记为${STATUS_LABELS[next]}。` })
      await load()
    } catch (reason) {
      toast.error({
        title: '更新评论状态失败',
        message: reason instanceof Error ? reason.message : '更新评论状态失败',
      })
    } finally {
      setBusy(false)
    }
  }

  async function removeComment(id: number) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await bulkUpdateComments([id], 'delete', csrfToken)
      setConfirmDeleteId(null)
      toast.success({ title: '评论已删除', message: `评论 #${id} 已删除。` })
      await load()
    } catch (reason) {
      toast.error({
        title: '删除评论失败',
        message: reason instanceof Error ? reason.message : '删除评论失败',
      })
    } finally {
      setBusy(false)
    }
  }

  async function runBulk(action: 'approve' | 'reject' | 'delete') {
    const ids = [...selected]
    if (ids.length === 0 || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await bulkUpdateComments(ids, action, csrfToken)
      setSelected(new Set())
      setBulkConfirm(null)
      const verb = action === 'approve' ? '通过' : action === 'reject' ? '拒绝' : '删除'
      toast.success({ title: '批量操作完成', message: `已${verb} ${result.updated} 条评论。` })
      await load()
    } catch (reason) {
      toast.error({
        title: '批量操作失败',
        message: reason instanceof Error ? reason.message : '批量操作失败',
      })
    } finally {
      setBusy(false)
    }
  }

  async function saveBlocklist() {
    if (blocklistBusy) return
    setBlocklistBusy(true)
    setError('')
    try {
      const terms = blocklist.split(/\r?\n/).map((term) => term.trim()).filter(Boolean)
      const saved = await saveCommentBlocklist(terms, csrfToken)
      const text = saved.join('\n')
      setBlocklist(text)
      setSavedBlocklist(text)
      toast.success({ title: '屏蔽词已保存', message: `共 ${saved.length} 条。` })
    } catch (reason) {
      toast.error({
        title: '保存屏蔽词失败',
        message: reason instanceof Error ? reason.message : '保存屏蔽词失败',
      })
    } finally {
      setBlocklistBusy(false)
    }
  }

  function toggle(id: number) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected((current) => (
      current.size === comments.length ? new Set() : new Set(comments.map((comment) => comment.id))
    ))
  }

  const allSelected = comments.length > 0 && selected.size === comments.length

  return (
    <section className="console-main comments-page">
      <header className="comments-head">
        <div>
          <p className="eyebrow">COMMENTS / MODERATION</p>
          <h1>评论与留言板</h1>
          <p>所有公开提交先进入待审核；只有已通过的评论会显示在公开页面。不保存 IP 地址。</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading}>刷新</button>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <div className="comments-tabs" role="tablist" aria-label="评论状态">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={status === tab.id}
            onClick={() => { setStatus(tab.id); setSelected(new Set()) }}
          >
            {tab.label}
            <span>{tab.id === 'all' ? counts.total : counts[tab.id]}</span>
          </button>
        ))}
      </div>

      <div className="comments-toolbar">
        <select
          value={pageFilter}
          onChange={(event) => { setPageFilter(event.target.value); setSelected(new Set()) }}
          aria-label="按页面筛选"
        >
          <option value="">全部页面</option>
          <option value="guestbook">留言板（guestbook）</option>
          {posts.map((post) => (
            <option key={post.slug} value={post.slug}>{post.title}（{post.slug}）</option>
          ))}
        </select>
        <label className="comments-select-all">
          <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={comments.length === 0} />
          全选当前列表
        </label>
        <span className="comments-total">
          {loading ? '读取中…' : `${total} 条${total > comments.length ? ` · 显示最近 ${comments.length} 条` : ''}`}
        </span>
      </div>

      {selected.size > 0 ? (
        <div className="comments-bulk">
          <strong>已选 {selected.size} 条</strong>
          {bulkConfirm ? (
            <>
              <span>确认批量{bulkConfirm === 'approve' ? '通过' : bulkConfirm === 'reject' ? '拒绝' : '删除'}？</span>
              <button type="button" onClick={() => void runBulk(bulkConfirm)} disabled={busy}>确认</button>
              <button type="button" onClick={() => setBulkConfirm(null)}>取消</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => void runBulk('approve')} disabled={busy}>通过所选</button>
              <button type="button" onClick={() => void runBulk('reject')} disabled={busy}>拒绝所选</button>
              <button type="button" className="is-danger" onClick={() => setBulkConfirm('delete')} disabled={busy}>删除所选</button>
            </>
          )}
        </div>
      ) : null}

      {loading && comments.length === 0 ? <p className="panel-note">正在读取评论…</p> : null}
      {!loading && comments.length === 0 ? (
        <p className="panel-note">{status === 'pending' ? '没有待审核的评论。' : '没有符合条件的评论。'}</p>
      ) : null}

      <div className="comment-admin-list">
        {comments.map((comment) => (
          <article key={comment.id} className={`comment-admin-card is-${comment.status}`}>
            <div className="comment-admin-top">
              <input
                type="checkbox"
                checked={selected.has(comment.id)}
                onChange={() => toggle(comment.id)}
                aria-label={`选择评论 #${comment.id}`}
              />
              <div className="comment-admin-meta">
                <strong>{comment.author}</strong>
                <span>#{comment.id}</span>
                {comment.page === 'guestbook' ? (
                  <span>guestbook · 留言板</span>
                ) : (
                  <button type="button" className="comment-page-link" onClick={() => onOpenArticle(comment.page)}>
                    {comment.page}
                  </button>
                )}
                <span>{new Date(comment.createdAt).toLocaleString('zh-CN')}</span>
                {comment.parentId ? <span>回复 #{comment.parentId}</span> : null}
                {safeCommentWebsite(comment.website) ? (
                  <a href={safeCommentWebsite(comment.website)} target="_blank" rel="noopener noreferrer nofollow">网站</a>
                ) : null}
              </div>
              <span className={`comment-status is-${comment.status}`}>{STATUS_LABELS[comment.status]}</span>
            </div>
            <p className="comment-admin-body">{comment.body}</p>
            <div className="comment-admin-actions">
              {comment.status !== 'approved' ? (
                <button type="button" onClick={() => void changeStatus(comment.id, 'approved')} disabled={busy}>通过</button>
              ) : null}
              {comment.status !== 'rejected' ? (
                <button type="button" onClick={() => void changeStatus(comment.id, 'rejected')} disabled={busy}>拒绝</button>
              ) : null}
              {comment.status !== 'pending' ? (
                <button type="button" onClick={() => void changeStatus(comment.id, 'pending')} disabled={busy}>移回待审核</button>
              ) : null}
              {confirmDeleteId === comment.id ? (
                <>
                  <span className="comment-delete-confirm">确认删除？</span>
                  <button type="button" className="is-danger" onClick={() => void removeComment(comment.id)} disabled={busy}>确认</button>
                  <button type="button" onClick={() => setConfirmDeleteId(null)}>取消</button>
                </>
              ) : (
                <button type="button" className="is-danger" onClick={() => setConfirmDeleteId(comment.id)} disabled={busy}>删除</button>
              )}
            </div>
          </article>
        ))}
      </div>

      <section className="settings-group comments-blocklist">
        <header>
          <span>BLOCK</span>
          <div>
            <h2>屏蔽词</h2>
            <p>每行一个词；命中称呼、正文或网站地址的提交会被自动拒绝，仍会进入审核列表。</p>
          </div>
        </header>
        <div className="comments-blocklist-body">
          <label>
            <span>屏蔽词列表（最多 100 条，不区分大小写）</span>
            <textarea
              rows={7}
              value={blocklist}
              placeholder={'例如：\nspam-keyword\n赌场'}
              onChange={(event) => setBlocklist(event.target.value)}
            />
          </label>
          <div className="comments-blocklist-actions">
            <button type="button" className="is-primary" onClick={() => void saveBlocklist()} disabled={blocklistBusy || blocklist === savedBlocklist}>
              {blocklistBusy ? '保存中…' : '保存屏蔽词'}
            </button>
            {blocklist !== savedBlocklist ? <span>有未保存的修改</span> : null}
          </div>
        </div>
      </section>
    </section>
  )
}
