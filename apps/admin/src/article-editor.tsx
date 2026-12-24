import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { parse } from 'yaml'
import {
  composeDocument,
  fieldsFromMetadata,
  previewMetadataFromFields,
  splitDocument,
  tagsToText,
  textToTags,
  type ArticleFields,
} from './article-document'
import {
  ArticleSaveConflict,
  ApiError,
  getAdminArticle,
  listAdminRevisions,
  putAdminArticle,
  readAdminRevision,
  restoreAdminRevision,
  trashAdminArticle,
  unpublishAdminArticle,
  uploadMedia,
  type ArticleRevision,
} from './auth'
import { ArticlePreview } from './article-preview'
import { ARTICLE_TEMPLATES as ARTICLE_TEMPLATE_OPTIONS, TEMPLATE_LABELS } from './article-templates'
import { MarkdownEditor } from './markdown-editor'
import { MediaPicker } from './media-picker'
import { EditorLayoutControl } from './editor/layout-controls'
import {
  readLayoutEnvironment,
  readStoredLayoutPreference,
  resolveEditorLayout,
  storeLayoutPreference,
  type LayoutPreference,
  type ResolvedLayout,
} from './editor/editor-layout'

const TEMPLATES = ARTICLE_TEMPLATE_OPTIONS.map((id) => ({ id, label: TEMPLATE_LABELS[id] }))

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
  const position = fields.coverPosition
  if (
    !position ||
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y) ||
    position.x < -50 || position.x > 50 ||
    position.y < -50 || position.y > 50
  ) {
    return '封面裁切位置必须在 -50 到 50 之间。'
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
  const [previewBody, setPreviewBody] = useState('')
  const [original, setOriginal] = useState('')
  const [layoutPreference, setLayoutPreference] = useState<LayoutPreference>(() => readStoredLayoutPreference())
  const [initialLayout] = useState(() => resolveEditorLayout(readLayoutEnvironment(readStoredLayoutPreference())))
  const [layout, setLayout] = useState<ResolvedLayout>(initialLayout.layout)
  const [mobile, setMobile] = useState(initialLayout.mobile)
  const layoutRef = useRef<ResolvedLayout>(initialLayout.layout)
  const [fullscreen, setFullscreen] = useState(false)
  const [singleView, setSingleView] = useState<'edit' | 'preview'>('edit')
  const [status, setStatus] = useState('正在读取文章…')
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [coverDragging, setCoverDragging] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  const coverPositionDrag = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    width: number
    height: number
  } | null>(null)
  const [revisions, setRevisions] = useState<ArticleRevision[]>([])
  const [revisionView, setRevisionView] = useState<{ name: string; content: string } | null>(null)
  const [restoring, setRestoring] = useState('')
  const [restoreConfirm, setRestoreConfirm] = useState<string | null>(null)

  const refreshRevisions = useCallback(async () => {
    try {
      setRevisions(await listAdminRevisions(slug))
    } catch {
      // The article itself still works; a failed history read is not fatal.
      setRevisions([])
    }
  }, [slug])

  const load = useCallback(async () => {
    setError('')
    setConflict(false)
    setStatus('正在读取文章…')
    try {
      const article = await getAdminArticle(slug)
      const parts = splitDocument(article.content)
      if (!parts) throw new Error('文章缺少 front matter')
      const metadata = parse(parts.front) as Record<string, unknown>
      const next = fieldsFromMetadata(metadata, slug)
      const nextBody = parts.body.replace(/^\n+/, '')
      setFields(next)
      setBody(nextBody)
      setPreviewBody(nextBody)
      setDigest(article.digest)
      setSingleView('edit')
      setOriginal(composeDocument(next, parts.body))
      setStatus('')
      setSavedAt(null)
      setRevisionView(null)
      await refreshRevisions()
    } catch (reason) {
      setStatus('')
      setError(reason instanceof ApiError && reason.status === 404 ? '这篇文章不存在，可能已经被删除或下线。' : reason instanceof Error ? reason.message : '读取失败')
    }
  }, [slug, refreshRevisions])

  useEffect(() => {
    void load()
  }, [load])

  const draft = useMemo(() => (fields ? composeDocument(fields, body) : ''), [fields, body])
  const dirty = Boolean(fields) && draft !== original

  useEffect(() => {
    function applyLayout() {
      const decision = resolveEditorLayout(readLayoutEnvironment(layoutPreference))
      setMobile(decision.mobile)
      if (decision.layout === layoutRef.current) return
      layoutRef.current = decision.layout
      setLayout(decision.layout)
    }
    applyLayout()
    window.addEventListener('resize', applyLayout)
    window.addEventListener('orientationchange', applyLayout)
    return () => {
      window.removeEventListener('resize', applyLayout)
      window.removeEventListener('orientationchange', applyLayout)
    }
  }, [layoutPreference])

  useEffect(() => {
    if (layout === 'split') setSingleView('edit')
  }, [layout])

  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewBody(body), 180)
    return () => window.clearTimeout(timer)
  }, [body])

  useEffect(() => {
    if (!fullscreen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setFullscreen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [fullscreen])

  function changeLayoutPreference(next: LayoutPreference) {
    storeLayoutPreference(next)
    setLayoutPreference(next)
    const decision = resolveEditorLayout(readLayoutEnvironment(next))
    layoutRef.current = decision.layout
    setLayout(decision.layout)
    setMobile(decision.mobile)
    if (next === 'split' && decision.mobile) {
      setNotice('已选择双栏，但此设备保持即时渲染以保证可读性。')
    } else if (next === 'auto') {
      setNotice(`已切换为自动布局（当前：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}）。`)
    } else {
      setNotice(`已切换为手动布局：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}。`)
    }
  }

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
      await refreshRevisions()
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

  function setCoverOffset(x: number, y: number) {
    const clamp = (value: number) => Math.max(-50, Math.min(50, Math.round(value)))
    setFields((previous) => previous ? {
      ...previous,
      coverPosition: { x: clamp(x), y: clamp(y) },
    } : previous)
  }

  function startCoverDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!fields || event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    coverPositionDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: fields.coverPosition.x,
      originY: fields.coverPosition.y,
      width: rect.width,
      height: rect.height,
    }
  }

  function moveCoverDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = coverPositionDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    setCoverOffset(
      drag.originX - (dx / Math.max(1, drag.width)) * 100,
      drag.originY - (dy / Math.max(1, drag.height)) * 100,
    )
  }

  function endCoverDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (coverPositionDrag.current?.pointerId !== event.pointerId) return
    coverPositionDrag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  async function uploadCover(file: File) {    setCoverUploading(true)
    setNotice(`正在上传 ${file.name}…`)
    try {
      const uploaded = await uploadMedia(file, csrfToken)
      setFields((previous) => (previous ? { ...previous, cover: uploaded.url } : previous))
      setNotice(`封面已上传：${uploaded.width}×${uploaded.height}，已转换为 WebP`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '封面上传失败')
    } finally {
      setCoverUploading(false)
    }
  }

  async function viewRevision(name: string) {
    setError('')
    try {
      const revision = await readAdminRevision(slug, name)
      setRevisionView({ name, content: revision.content })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取该修订')
    }
  }

  async function restoreRevision(name: string) {
    setRestoring(name)
    setRestoreConfirm(null)
    setError('')
    try {
      await restoreAdminRevision(slug, name, digest, csrfToken)
      await load()
      const revision = revisions.find((item) => item.name === name)
      setNotice(`已恢复到 ${revision ? new Date(revision.modifiedAt).toLocaleString('zh-CN') : name}`)
    } catch (reason) {
      if (reason instanceof ArticleSaveConflict) {
        setConflict(true)
        setError('恢复被拒绝：服务器上的版本已变化，请先重新加载。')
      } else {
        setError(reason instanceof Error ? reason.message : '恢复失败')
      }
    } finally {
      setRestoring('')
    }
  }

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
          {dirty ? <span className="article-state is-dirty" aria-live="polite">未保存</span> : <span className="article-state" aria-live="polite">已同步</span>}
          {savedAt ? <span className="article-state">保存于 {new Date(savedAt).toLocaleTimeString('zh-CN')}</span> : null}
          <button type="button" onClick={() => void save()} disabled={busy || !dirty}>保存</button>
          <button
            type="button"
            className="is-primary"
            onClick={() => { void save().then((ok) => { if (ok) onNavigate('publish') }) }}
            disabled={busy}
          >
            保存并发布
          </button>
          <button type="button" onClick={() => onNavigate('posts')}>返回列表</button>
        </div>
      </header>

      {error && !conflict ? <p className="form-error" role="alert">{error}</p> : null}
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
          <span>封面 cover（/media/... 或 https://...；可直接把图片拖进来上传）</span>
          <div
            className="cover-field"
            data-dragging={coverDragging}
            onDragOver={(event) => { event.preventDefault(); setCoverDragging(true) }}
            onDragLeave={() => setCoverDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setCoverDragging(false)
              const file = event.dataTransfer.files?.[0]
              if (file) void uploadCover(file)
            }}
          >
            <input
              value={fields.cover}
              placeholder="留空则自动取正文第一张图"
              onChange={(event) => setFields({ ...fields, cover: event.target.value })}
            />
            <button type="button" onClick={() => setPickerOpen(true)}>从媒体库选择</button>
          </div>
          {coverUploading ? <span className="panel-note">正在上传封面…</span> : null}
        </label>
        {fields.cover ? (
          <div className="cover-position-block">
            <div className="cover-position-heading">
              <span>封面裁切位置</span>
              <span>以图片中心为原点 · X {fields.coverPosition.x} / Y {fields.coverPosition.y}</span>
            </div>
            <div
              className="cover-position-preview"
              aria-hidden="true"
              onPointerDown={startCoverDrag}
              onPointerMove={moveCoverDrag}
              onPointerUp={endCoverDrag}
              onPointerCancel={endCoverDrag}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fields.cover}
                alt=""
                draggable={false}
                style={{ objectPosition: `${50 + fields.coverPosition.x}% ${50 + fields.coverPosition.y}%` }}
              />
              <div className="cover-position-sample">
                <span className="eyebrow">ARTICLE / COVER PREVIEW</span>
                <strong>{fields.title || '文章标题'}</strong>
                <span>{fields.summary || '导语会显示在封面标题区的半透明遮罩上。'}</span>
              </div>
            </div>
            <div className="cover-position-controls">
              <label>
                <span>水平偏移 X<output>{fields.coverPosition.x > 0 ? '+' : ''}{fields.coverPosition.x}%</output></span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={fields.coverPosition.x}
                  onChange={(event) => setCoverOffset(Number(event.target.value), fields.coverPosition.y)}
                />
              </label>
              <label>
                <span>垂直偏移 Y<output>{fields.coverPosition.y > 0 ? '+' : ''}{fields.coverPosition.y}%</output></span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={fields.coverPosition.y}
                  onChange={(event) => setCoverOffset(fields.coverPosition.x, Number(event.target.value))}
                />
              </label>
              <div className="cover-position-meta">
                <span>拖动预览或滑块调整；标题区会随屏幕宽度变化并沿用同一中心偏移。</span>
                <button
                  type="button"
                  onClick={() => setCoverOffset(0, 0)}
                  disabled={fields.coverPosition.x === 0 && fields.coverPosition.y === 0}
                >
                  重置居中
                </button>
              </div>
            </div>
          </div>
        ) : null}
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

      <div className="article-body">
        <div className="article-body-head">
          <span className="article-body-label">正文 Markdown</span>
          <div className="article-body-tools">
            {layout === 'single' ? (
              <div className="layout-mode-switch article-view-tabs" role="tablist" aria-label="单栏显示模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={singleView === 'edit'}
                  onClick={() => setSingleView('edit')}
                >
                  编辑
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={singleView === 'preview'}
                  onClick={() => setSingleView('preview')}
                >
                  公开预览
                </button>
              </div>
            ) : null}
            <EditorLayoutControl
              preference={layoutPreference}
              resolvedLayout={layout}
              mobile={mobile}
              onChange={changeLayoutPreference}
              className="article-body-layout"
            />
          </div>
        </div>
        {layout === 'single' && singleView === 'edit' ? (
          <p className="article-body-hint">
            即时渲染使用 Vditor 编辑管线；提示块与完整公开版式请切换到「公开预览」或双栏。
            {/^\s*:::\s*(?:tip|note|info|warning|danger|success|details|gallery)\b/m.test(body)
              ? ' 当前正文包含 ::: 自定义块（提示块 / Gallery 图注等），即时渲染会保留 Markdown 源文，公开预览会按公开站渲染管线显示。'
              : ''}
          </p>
        ) : null}
        <div
          className={`article-body-stage${fullscreen ? ' is-fullscreen' : ''}`}
          data-editor-layout={layout}
          data-single-view={layout === 'single' ? singleView : 'split'}
        >
          <MarkdownEditor
            value={body}
            csrfToken={csrfToken}
            mode={layout === 'split' ? 'sv' : 'ir'}
            layout={layout}
            template={previewMetadataFromFields(fields).template}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((value) => !value)}
            onChange={setBody}
            onNotice={setNotice}
          />
          {layout === 'split' || singleView === 'preview' ? (
            <section
              className="article-body-preview nf-prose-preview"
              aria-label={`公开站版式预览：${TEMPLATE_LABELS[previewMetadataFromFields(fields).template]}`}
            >
              <ArticlePreview metadata={previewMetadataFromFields(fields)} content={previewBody} />
            </section>
          ) : null}
        </div>
      </div>

      {notice ? <p className="panel-note" role="status">{notice}</p> : null}

      <details className="article-revisions">
        <summary>修订历史 · {revisions.length}</summary>
        {revisions.length === 0 ? (
          <p className="panel-note">保存文章时会自动生成快照，最多保留 20 份。</p>
        ) : (
          <ol className="article-revision-list">
            {revisions.map((revision) => (
              <li key={revision.name}>
                <span>{new Date(revision.modifiedAt).toLocaleString('zh-CN')}</span>
                <span>{(revision.bytes / 1024).toFixed(0)} KB</span>
                <button type="button" onClick={() => void viewRevision(revision.name)}>查看</button>
                {restoreConfirm === revision.name ? (
                  <>
                    <span className="article-restore-hint">当前版本会先快照</span>
                    <button
                      type="button"
                      className="is-danger"
                      onClick={() => void restoreRevision(revision.name)}
                      disabled={restoring === revision.name}
                    >
                      {restoring === revision.name ? '恢复中…' : '确认恢复'}
                    </button>
                    <button type="button" onClick={() => setRestoreConfirm(null)}>取消</button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRestoreConfirm(revision.name)}
                    disabled={restoring === revision.name}
                  >
                    恢复
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </details>

      {revisionView ? (
        <div className="article-revision-preview">
          <header>
            <strong>修订 {revisionView.name}</strong>
            <button type="button" onClick={() => setRevisionView(null)}>关闭</button>
          </header>
          <pre>{revisionView.content}</pre>
        </div>
      ) : null}
      {pickerOpen ? (
        <MediaPicker
          onPick={(url) => {
            setFields((previous) => (previous ? { ...previous, cover: url } : previous))
            setPickerOpen(false)
          }}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}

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
