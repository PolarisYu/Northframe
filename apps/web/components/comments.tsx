'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'

interface PublicComment {
  id: number
  parentId: number | null
  author: string
  website: string
  body: string
  createdAt: string
}

function commentDate(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function safeWebsite(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}

function CommentNode({
  comment,
  childrenByParent,
  onReply,
  depth,
}: {
  comment: PublicComment
  childrenByParent: Map<number, PublicComment[]>
  onReply: (comment: PublicComment) => void
  depth: number
}) {
  const children = childrenByParent.get(comment.id) ?? []
  const website = safeWebsite(comment.website)
  return (
    <li className={depth > 0 ? 'comment-item is-reply' : 'comment-item'}>
      <div className="comment-meta">
        <strong>{comment.author}</strong>
        {website ? (
          <a href={website} target="_blank" rel="noopener noreferrer nofollow">网站</a>
        ) : null}
        <time dateTime={comment.createdAt}>{commentDate(comment.createdAt)}</time>
        <button type="button" onClick={() => onReply(comment)}>回复</button>
      </div>
      <p className="comment-body">{comment.body}</p>
      {children.length > 0 && depth < 3 ? (
        <ul className="comment-children">
          {children.map((child) => (
            <CommentNode
              key={child.id}
              comment={child}
              childrenByParent={childrenByParent}
              onReply={onReply}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function Comments({
  page,
  title = '评论',
  description = '所有评论提交后需要审核，通过后才会公开显示。',
}: {
  page: string
  title?: string
  description?: string
}) {
  const [comments, setComments] = useState<PublicComment[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [author, setAuthor] = useState('')
  const [website, setWebsite] = useState('')
  const [body, setBody] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [replyTo, setReplyTo] = useState<PublicComment | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [submitError, setSubmitError] = useState('')
  const startedAt = useRef(0)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    startedAt.current = Date.now()
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const response = await fetch(`/api/v1/comments?page=${encodeURIComponent(page)}`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
        cache: 'no-store',
      })
      if (!response.ok) {
        const value = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(value?.error ?? '无法读取评论')
      }
      const value = await response.json() as { comments?: PublicComment[] }
      setComments(Array.isArray(value.comments) ? value.comments : [])
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : '无法读取评论')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    void load()
  }, [load])

  const { roots, childrenByParent } = useMemo(() => {
    const ids = new Set(comments.map((comment) => comment.id))
    const children = new Map<number, PublicComment[]>()
    const top: PublicComment[] = []
    for (const comment of comments) {
      if (comment.parentId !== null && ids.has(comment.parentId)) {
        const list = children.get(comment.parentId) ?? []
        list.push(comment)
        children.set(comment.parentId, list)
      } else {
        top.push(comment)
      }
    }
    return { roots: top, childrenByParent: children }
  }, [comments])

  function reply(comment: PublicComment) {
    setReplyTo(comment)
    setNotice('')
    setSubmitError('')
    bodyRef.current?.focus()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setSubmitError('')
    setNotice('')
    try {
      const response = await fetch('/api/v1/comments', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          page,
          author,
          website,
          body,
          parentId: replyTo?.id,
          honeypot,
          startedAt: startedAt.current || Date.now(),
        }),
      })
      const value = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(value?.error ?? '评论提交失败')
      setBody('')
      setWebsite('')
      setReplyTo(null)
      setHoneypot('')
      startedAt.current = Date.now()
      setNotice('已提交，审核通过后会显示在这里。')
    } catch (reason) {
      setSubmitError(reason instanceof Error ? reason.message : '评论提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section id="comments" className="comments-section" aria-label={title}>
      <header className="comments-section-head">
        <p className="eyebrow">DISCUSSION / MODERATED</p>
        <h2>{title} · {comments.length}</h2>
        <p>{description}</p>
      </header>

      {loadError ? <p className="comments-error" role="alert">{loadError}</p> : null}
      {loading && comments.length === 0 ? <p className="comments-empty">正在读取评论…</p> : null}
      {!loading && !loadError && roots.length === 0 ? (
        <p className="comments-empty">还没有公开评论，欢迎留下第一条。</p>
      ) : null}
      <ul className="comment-list">
        {roots.map((comment) => (
          <CommentNode
            key={comment.id}
            comment={comment}
            childrenByParent={childrenByParent}
            onReply={reply}
            depth={0}
          />
        ))}
      </ul>

      <form className="comment-form" onSubmit={(event) => void submit(event)}>
        <h3>{replyTo ? `回复 ${replyTo.author}` : '写下评论'}</h3>
        {replyTo ? (
          <div className="comment-reply-target">
            <span>回复 #{replyTo.id} · {replyTo.author}</span>
            <button type="button" onClick={() => setReplyTo(null)}>取消回复</button>
          </div>
        ) : null}
        <div className="comment-form-row">
          <label>
            <span>称呼</span>
            <input
              value={author}
              maxLength={40}
              required
              autoComplete="nickname"
              onChange={(event) => setAuthor(event.target.value)}
              disabled={submitting}
            />
          </label>
          <label>
            <span>网站（可选，仅 https://）</span>
            <input
              value={website}
              maxLength={300}
              type="url"
              placeholder="https://example.com"
              autoComplete="url"
              onChange={(event) => setWebsite(event.target.value)}
              disabled={submitting}
            />
          </label>
        </div>
        <label className="comment-form-body">
          <span>内容（纯文本，不支持 HTML）</span>
          <textarea
            ref={bodyRef}
            value={body}
            maxLength={2000}
            rows={5}
            required
            onChange={(event) => setBody(event.target.value)}
            disabled={submitting}
          />
        </label>
        <label className="comment-honeypot" aria-hidden="true">
          <span>公司</span>
          <input
            value={honeypot}
            tabIndex={-1}
            autoComplete="off"
            onChange={(event) => setHoneypot(event.target.value)}
          />
        </label>
        {submitError ? <p className="comments-error" role="alert">{submitError}</p> : null}
        {notice ? <p className="comments-notice" role="status">{notice}</p> : null}
        <button type="submit" disabled={submitting}>
          {submitting ? '正在提交…' : '提交评论'}
        </button>
        <p className="comment-form-note">评论默认进入待审核队列；提交即表示同意公开显示称呼与内容。</p>
      </form>
    </section>
  )
}
