import { useCallback, useEffect, useMemo, useState } from 'react'
import { parse } from 'yaml'
import { Markdown } from '@northframe/ui/markdown'
import {
  composeDocument,
  splitDocument,
  tagsToText,
  textToTags,
  type ArticleFields,
} from './article-document'
import {
  ArticleSaveConflict,
  ApiError,
  getAdminArticle,
  putAdminArticle,
  trashAdminArticle,
  unpublishAdminArticle,
} from './auth'

const TEMPLATES = [
  { id: 'metro-technical', label: 'Metro Technical' },
  { id: 'editorial-serif', label: 'Editorial Serif' },
  { id: 'swiss-research', label: 'Swiss Research' },
  { id: 'photo-journal', label: 'Photo Journal' },
  { id: 'project-log', label: 'Project Log' },
]

const VISIBILITIES = [
  { id: 'public', label: '公开' },
  { id: 'unlisted', label: '不列出' },
]

function validate(fields: ArticleFields) {
  if (!fields.title.trim()) return '标题不能为空。'
  if (fields.summary.trim().length < 20) return '导语（summary）至少 20 个字符，会显示在主页卡片与搜索结果里。'
  if (fields.summary.length > 500) return '导语不能超过 500 个字符。'
  if (!fields.category.trim()) return '分类不能为空。'
  if (fields.tags.length > 16) return '标签最多 16 个。'
  if (fields.tags.some((tag) => tag.length > 40)) return '单个标签不能超过 40 个字符。'
  if (fields.cover && !fields.cover.startsWith('/media/') && !fields.cover.startsWith('https://')) {
    return '封面只能是 /media/... 或 https://...'
  }
  return ''
}

export function ArticleEditor({
  slug,
  csrfToken,
  onNavigate,
}: {
  slug: string
  csrfToken: string
  onNavigate: (target: 'posts' | 'publish') => void
}) {
  const [digest, setDigest] = useState('')
  const [fields, setFields] = useState<ArticleFields | null>(null)
  const [body, setBody] = useState('')
  const [original, setOriginal] = useState('')
  const [status, setStatus] = useState('正在读取文章…')
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const load = useCallback(async () => {
    setError('')
    setConflict(false)
    setStatus('正在读取文章…')
    try {
      const article = await getAdminArticle(slug)
      const parts = splitDocument(article.content)
      if (!parts) throw new Error('文章缺少 front matter')
      const metadata = parse(parts.front) as Record<string, unknown>
      const next: ArticleFields = {
        title: String(metadata.title ?? ''),
        slug: String(metadata.slug ?? slug),
        summary: String(metadata.summary ?? ''),
        publishedAt: String(metadata.publishedAt ?? ''),
        updatedAt: typeof metadata.updatedAt === 'string' ? metadata.updatedAt : '',
        category: String(metadata.category ?? ''),
        tags: Array.isArray(metadata.tags) ? metadata.tags.map(String) : [],
        cover: typeof metadata.cover === 'string' ? metadata.cover : '',
        top: typeof metadata.top === 'number' ? metadata.top : 0,
        template: String(metadata.template ?? 'metro-technical'),
        visibility: String(metadata.visibility ?? 'public'),
      }
      setFields(next)
      setBody(parts.body.replace(/^\n+/, ''))
      setDigest(article.digest)
      setOriginal(composeDocument(next, parts.body))
      setStatus('')
      setSavedAt(null)
    } catch (reason) {
      setStatus('')
      setError(reason instanceof ApiError && reason.status === 404 ? '这篇文章不存在，可能已经被删除或下线。' : reason instanceof Error ? reason.message : '读取失败')
    }
  }, [slug])

  useEffect(() => {
    void load()
  }, [load])

  const draft = useMemo(() => (fields ? composeDocument(fields, body) : ''), [fields, body])
  const dirty = Boolean(fields) && draft !== original

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function save(): Promise<boolean> {
    if (!fields || busy) return false
    const problem = validate(fields)
    if (problem) {
      setError(problem)
      return false
    }
    setBusy(true)
    setError('')
    const nextFields = { ...fields, updatedAt: new Date().toISOString() }
    const content = composeDocument(nextFields, body)
    try {
      const result = await putAdminArticle(slug, content, digest, csrfToken)
      setDigest(result.digest)
      setFields(nextFields)
      setOriginal(content)
      setSavedAt(Date.now())
      setStatus('')
      return true
    } catch (reason) {
      if (reason instanceof ArticleSaveConflict) {
        setConflict(true)
        setError('保存被拒绝：服务器上的版本已变化（可能是另一个标签页保存过）。')
      } else {
        setError(reason instanceof Error ? reason.message : '保存失败')
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  async function unpublish() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await unpublishAdminArticle(slug, csrfToken)
      onNavigate('posts')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '下线失败')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await trashAdminArticle(slug, digest, csrfToken)
      onNavigate('posts')
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 409
        ? '删除被拒绝：服务器上的版本已变化，请重新加载。'
        : reason instanceof Error ? reason.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!fields) {
    return (
      <section className="console-main article-editor">
        <p className="eyebrow">ARTICLE / LOADING</p>
        <h1>{slug}</h1>
        {status ? <p className="panel-note">{status}</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {error ? <button type="button" onClick={() => void load()}>重试</button> : null}
      </section>
    )
  }

  return (
    <section className="console-main article-editor">
      <header className="article-editor-head">
        <div>
          <p className="eyebrow">ARTICLE / EDIT IN PLACE</p>
          <h1>{fields.title || slug}</h1>
        </div>
        <div className="article-editor-actions">
          {dirty ? <span className="article-state is-dirty">未保存</span> : <span className="article-state">已同步</span>}
          {savedAt ? <span className="article-state">保存于 {new Date(savedAt).toLocaleTimeString('zh-CN')}</span> : null}
          <button type="button" onClick={() => void save()} disabled={busy || !dirty}>保存</button>
          <button
            type="button"
            onClick={() => { void save().then((ok) => { if (ok) onNavigate('publish') }) }}
            disabled={busy}
          >
            保存并发布
          </button>
          <button type="button" onClick={() => onNavigate('posts')}>返回列表</button>
        </div>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {conflict ? (
        <div className="article-conflict" role="alert">
          <span>本地修改与服务器版本冲突。</span>
          <button type="button" onClick={() => void load()}>放弃本地修改并重新加载</button>
        </div>
      ) : null}

      <div className="article-meta">
        <label>
          <span>标题</span>
          <input value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} />
        </label>
        <label>
          <span>slug（路径，不随标题变化）</span>
          <input value={fields.slug} readOnly />
        </label>
        <label className="is-wide">
          <span>导语 summary · {fields.summary.length} 字（主页卡片与搜索显示这段）</span>
          <textarea
            rows={3}
            value={fields.summary}
            onChange={(event) => setFields({ ...fields, summary: event.target.value })}
          />
        </label>
        <label>
          <span>分类</span>
          <input value={fields.category} onChange={(event) => setFields({ ...fields, category: event.target.value })} />
        </label>
        <label>
          <span>标签（逗号分隔）</span>
          <input
            value={tagsToText(fields.tags)}
            onChange={(event) => setFields({ ...fields, tags: textToTags(event.target.value) })}
          />
        </label>
        <label className="is-wide">
          <span>封面 cover（/media/... 或 https://...）</span>
          <input
            value={fields.cover}
            placeholder="留空则自动取正文第一张图"
            onChange={(event) => setFields({ ...fields, cover: event.target.value })}
          />
        </label>
        <label>
          <span>版式</span>
          <select value={fields.template} onChange={(event) => setFields({ ...fields, template: event.target.value })}>
            {TEMPLATES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label>
          <span>可见性</span>
          <select value={fields.visibility} onChange={(event) => setFields({ ...fields, visibility: event.target.value })}>
            {VISIBILITIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label>
          <span>置顶权重 top</span>
          <input
            type="number"
            min={0}
            max={10000}
            value={fields.top}
            onChange={(event) => setFields({ ...fields, top: Number(event.target.value) || 0 })}
          />
        </label>
        <label>
          <span>发布时间（只读）</span>
          <input value={fields.publishedAt} readOnly />
        </label>
      </div>

      <div className="article-body-grid">
        <label className="article-body-editor">
          <span>正文 Markdown</span>
          <textarea
            value={body}
            spellCheck={false}
            onChange={(event) => setBody(event.target.value)}
          />
        </label>
        <div className="article-body-preview">
          <span>预览</span>
          <div className="article-preview-surface">
            <Markdown>{body}</Markdown>
          </div>
        </div>
      </div>

      <footer className="article-danger">
        <div>
          <strong>下线</strong>
          <p>把文章移到服务器草稿，公开站点在下次构建后移除。</p>
          {confirmUnpublish ? (
            <div className="article-danger-confirm">
              <button type="button" onClick={() => void unpublish()} disabled={busy}>确认下线</button>
              <button type="button" onClick={() => setConfirmUnpublish(false)}>取消</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmUnpublish(true)}>下线文章</button>
          )}
        </div>
        <div>
          <strong>删除</strong>
          <p>移入 content/trash，不会立即永久删除。</p>
          {confirmDelete ? (
            <div className="article-danger-confirm">
              <button type="button" onClick={() => void remove()} disabled={busy}>确认删除</button>
              <button type="button" onClick={() => setConfirmDelete(false)}>取消</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} disabled={dirty}>删除文章</button>
          )}
          {dirty ? <span className="panel-note">先保存或重新加载后再删除。</span> : null}
        </div>
      </footer>
    </section>
  )
}
