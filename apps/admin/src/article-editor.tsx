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
  DraftSaveConflict,
  deleteDraft,
  getAdminArticle,
  getDraft,
  listAdminRevisions,
  promoteDraft,
  promoteDraftPrivate,
  PromoteConflict,
  putAdminArticle,
  putDraft,
  readAdminRevision,
  restoreAdminRevision,
  trashAdminArticle,
  unpublishAdminArticle,
  uploadMedia,
  uploadPrivateMedia,
  type ArticleRevision,
} from './auth'
import type { EditingTarget } from './admin-routes'
import { ARTICLE_TEMPLATES as ARTICLE_TEMPLATE_OPTIONS, TEMPLATE_LABELS } from './article-templates'
import { Editor as NorthframeEditor } from '@northframe/editor'
import { createNorthframeEditorAdapter } from './northframe-editor-adapter'
import { MediaPicker } from './media-picker'
import { useToast } from './toast'
import { EditorLayoutControl } from './editor/layout-controls'
import {
  clearRecovery,
  loadRecovery,
  saveRecovery,
  type RecoveryTarget,
} from './editor/recovery'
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
  if (fields.summary.trim().length < 20) return '导语（summary）不能少于 20 个字符，它显示在首页卡片和列表摘要里。'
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
  target,
  csrfToken,
  onNavigate,
  onOpenDraft,
  onOpenPost,
}: {
  target: EditingTarget
  csrfToken: string
  onNavigate: (target: 'posts' | 'publish') => void
  onOpenDraft?: (slug: string) => void
  onOpenPost?: (slug: string) => void
}) {
  const { kind, slug } = target
  const isDraft = kind === 'draft'
  const toast = useToast()
  const recoveryTarget = useMemo<RecoveryTarget>(() => ({ kind, slug }), [kind, slug])

  const [digest, setDigest] = useState('')
  const [fields, setFields] = useState<ArticleFields | null>(null)
  const [body, setBody] = useState('')
  const [original, setOriginal] = useState('')
  const [layoutPreference, setLayoutPreference] = useState<LayoutPreference>(() => readStoredLayoutPreference())
  const [initialLayout] = useState(() => resolveEditorLayout(readLayoutEnvironment(readStoredLayoutPreference())))
  const [layout, setLayout] = useState<ResolvedLayout>(initialLayout.layout)
  const [mobile, setMobile] = useState(initialLayout.mobile)
  const layoutRef = useRef<ResolvedLayout>(initialLayout.layout)
  const [fullscreen, setFullscreen] = useState(false)
  const [singleView, setSingleView] = useState<'edit' | 'preview'>('edit')
  const [status, setStatus] = useState(isDraft ? '正在读取草稿…' : '正在读取文章…')
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [localBackupAt, setLocalBackupAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [privateUpload, setPrivateUpload] = useState(false)
  const [localRestored, setLocalRestored] = useState(false)
  const [confirmPromote, setConfirmPromote] = useState(false)
  const [promoteConflictDigest, setPromoteConflictDigest] = useState<string | null>(null)
  const [showPrivateForm, setShowPrivateForm] = useState(false)
  const [privatePassword, setPrivatePassword] = useState('')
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
    if (isDraft) {
      setRevisions([])
      return
    }
    try {
      setRevisions(await listAdminRevisions(slug))
    } catch {
      // The article itself still works; a failed history read is not fatal.
      setRevisions([])
    }
  }, [isDraft, slug])

  const load = useCallback(async (options?: { ignoreRecovery?: boolean }) => {
    setError('')
    setConflict(false)
    setConfirmPromote(false)
    setPromoteConflictDigest(null)
    setShowPrivateForm(false)
    setPrivatePassword('')
    setRevisionView(null)
    setStatus(isDraft ? '正在读取草稿…' : '正在读取文章…')
    setFields(null)
    setBody('')
    try {
      const document = isDraft ? await getDraft(slug) : await getAdminArticle(slug)
      const parts = splitDocument(document.content)
      if (!parts) throw new Error(isDraft ? '草稿缺少 front matter' : '文章缺少 front matter')
      const metadata = parse(parts.front) as Record<string, unknown>
      const serverFields = fieldsFromMetadata(metadata, slug)
      const serverDocument = composeDocument(serverFields, parts.body)

      let nextFields = serverFields
      let nextBody = parts.body.replace(/^\n+/, '')
      let restored = false
      let staleBase = false

      if (!options?.ignoreRecovery) {
        const recovery = await loadRecovery(recoveryTarget).catch(() => null)
        if (recovery && recovery.content !== serverDocument) {
          const recoveredParts = splitDocument(recovery.content)
          if (recoveredParts) {
            try {
              const recoveredMetadata = parse(recoveredParts.front) as Record<string, unknown>
              nextFields = fieldsFromMetadata(recoveredMetadata, slug)
              nextBody = recoveredParts.body.replace(/^\n+/, '')
              restored = true
              staleBase = Boolean(recovery.baseDigest && recovery.baseDigest !== document.digest)
            } catch {
              // Ignore malformed local recovery and use the server revision.
            }
          }
        }
      }

      setFields(nextFields)
      setBody(nextBody)
      setDigest(document.digest)
      setSingleView('edit')
      setOriginal(serverDocument)
      setStatus('')
      setSavedAt(null)
      setLocalBackupAt(null)
      setLocalRestored(restored)
      await refreshRevisions()
      if (options?.ignoreRecovery) {
        void clearRecovery(recoveryTarget).catch(() => undefined)
      }
      if (restored) {
        setNotice(staleBase
          ? '已恢复本地自动保存的修改；服务器版本在本地备份后已变化，保存会被拒绝并提示冲突，请重新加载。'
          : '已恢复本地自动保存的未保存修改；可继续编辑，或放弃本地修改并重新加载。')
      } else {
        setNotice('')
      }
    } catch (reason) {
      setStatus('')
      setLocalRestored(false)
      setError(
        reason instanceof ApiError && reason.status === 404
          ? isDraft ? '这篇草稿不存在，可能已经被删除。' : '这篇文章不存在，可能已经被删除或下线。'
          : reason instanceof Error ? reason.message : '读取失败',
      )
    }
  }, [isDraft, slug, recoveryTarget, refreshRevisions])

  useEffect(() => {
    void load()
  }, [load])

  const currentDocument = useMemo(() => (fields ? composeDocument(fields, body) : ''), [fields, body])
  const dirty = Boolean(fields) && currentDocument !== original

  useEffect(() => {
    if (!fields) return
    if (!dirty) {
      void clearRecovery(recoveryTarget).catch(() => undefined)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      const updatedAt = Date.now()
      saveRecovery(recoveryTarget, currentDocument, updatedAt, digest || null)
        .then(() => { if (!cancelled) setLocalBackupAt(updatedAt) })
        .catch(() => undefined)
    }, 650)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [fields, currentDocument, dirty, digest, recoveryTarget])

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

  const previewMetadata = useMemo(() => previewMetadataFromFields(fields), [fields])
  const editorAdapter = useMemo(
    () => createNorthframeEditorAdapter({
      metadata: previewMetadata,
      csrfToken,
      uploadImage: async (file) => {
        toast.info({ title: '正在上传图片', message: file.name, duration: 1800 })
        const uploaded = privateUpload
          ? await uploadPrivateMedia(file, csrfToken)
          : await uploadMedia(file, csrfToken)
        return { url: uploaded.url, alt: file.name.replace(/[[\]]/g, ' ').trim() }
      },
    }),
    [previewMetadata, csrfToken, privateUpload, toast],
  )

  function togglePrivateUpload() {
    const next = !privateUpload
    setPrivateUpload(next)
    toast.info(next
      ? '编辑器内图片将上传到私有媒体 /private-media/…；仅私密文章授权后可见，公开文章请切回公开。'
      : '编辑器内图片将上传到公开媒体 /media/…，可被公开访问。')
  }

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
      toast.warning('已选择双栏，但此设备保持即时渲染以保证可读性。')
    } else if (next === 'auto') {
      toast.info(`已切换为自动布局（当前：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}）。`)
    } else {
      toast.info(`已切换为手动布局：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}。`)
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
    if (!isDraft) {
      const problem = validate(fields)
      if (problem) {
        setError(problem)
        toast.error({ title: '无法保存', message: problem })
        return false
      }
    }
    setBusy(true)
    setError('')
    try {
      if (isDraft) {
        const content = composeDocument(fields, body)
        const result = await putDraft(slug, content, digest || null, csrfToken)
        const savedAtValue = Date.now()
        setDigest(result.digest)
        setOriginal(content)
        setConflict(false)
        setSavedAt(savedAtValue)
        setLocalRestored(false)
        setNotice('')
        setStatus('')
        toast.success({
          title: '草稿已保存',
          message: `${slug} 已保存到服务器 · ${new Date(savedAtValue).toLocaleTimeString('zh-CN')}`,
        })
        return true
      }
      const nextFields = { ...fields, updatedAt: new Date().toISOString() }
      const content = composeDocument(nextFields, body)
      const result = await putAdminArticle(slug, content, digest, csrfToken)
      const savedAtValue = Date.now()
      setDigest(result.digest)
      setFields(nextFields)
      setOriginal(content)
      setConflict(false)
      setSavedAt(savedAtValue)
      setLocalRestored(false)
      setNotice('')
      setStatus('')
      await refreshRevisions()
      toast.success({
        title: '文章已保存',
        message: `${slug} · ${new Date(savedAtValue).toLocaleTimeString('zh-CN')} 已同步到服务器`,
      })
      return true
    } catch (reason) {
      if (reason instanceof ArticleSaveConflict || reason instanceof DraftSaveConflict) {
        const message = isDraft
          ? '保存被拒绝：服务器上的草稿已变化（可能是另一个标签页保存过）。'
          : '保存被拒绝：服务器上的版本已变化（可能是另一个标签页保存过）。'
        setConflict(true)
        setError(message)
        toast.error({ title: '保存被拒绝', message })
      } else {
        const message = reason instanceof Error ? reason.message : '保存失败'
        setError(message)
        toast.error({ title: '保存失败', message })
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  async function promotePublic() {
    if (!fields || busy) return
    if (dirty) {
      const message = '请先保存草稿，再转为公开。'
      setError(message)
      toast.warning({ title: '需要先保存', message })
      return
    }
    const problem = validate(fields)
    if (problem) {
      setError(problem)
      toast.error({ title: '无法转为公开', message: problem })
      return
    }
    if (!confirmPromote && !promoteConflictDigest) {
      setConfirmPromote(true)
      setError('')
      return
    }
    setConfirmPromote(false)
    setBusy(true)
    setError('')
    try {
      await promoteDraft(slug, csrfToken, promoteConflictDigest ?? undefined)
      setPromoteConflictDigest(null)
      toast.success({
        title: '草稿已转为公开',
        message: `${slug} 已复制到公开内容目录；请到「发布」执行构建。`,
        duration: 6500,
        actions: [
          { label: '前往发布', onClick: () => onNavigate('publish') },
          ...(onOpenPost ? [{ label: '打开已发布文章', onClick: () => onOpenPost(slug) }] : []),
        ],
      })
    } catch (reason) {
      if (reason instanceof PromoteConflict) {
        if (reason.currentDigest) {
          setPromoteConflictDigest(reason.currentDigest)
          toast.warning('公开文章已被修改。再次点击确认覆盖公开文章。')
        } else {
          toast.warning('公开文章状态已变化，请重试。')
        }
      } else {
        const message = reason instanceof Error ? reason.message : '转为公开失败'
        setError(message)
        toast.error({ title: '转为公开失败', message })
      }
    } finally {
      setBusy(false)
    }
  }

  async function promotePrivate() {
    if (!fields || busy) return
    if (dirty) {
      const message = '请先保存草稿，再转为私密。'
      setError(message)
      toast.warning({ title: '需要先保存', message })
      return
    }
    const problem = validate(fields)
    if (problem) {
      setError(problem)
      toast.error({ title: '无法转为私密', message: problem })
      return
    }
    if (!showPrivateForm) {
      setShowPrivateForm(true)
      setError('')
      return
    }
    if (privatePassword.length < 12 || privatePassword.length > 256) {
      const message = '私密文章密码需要 12–256 个字符。'
      setError(message)
      toast.error({ title: '密码不合规', message })
      return
    }
    setBusy(true)
    setError('')
    try {
      await promoteDraftPrivate(slug, privatePassword, csrfToken)
      setShowPrivateForm(false)
      setPrivatePassword('')
      toast.success({
        title: '私密文章已生成',
        message: `访问授权已绑定文章密码；读者通过 /private/${slug}/ 输入密码阅读。`,
        duration: 6000,
      })
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '转为私密失败'
      setError(message)
      toast.error({ title: '转为私密失败', message })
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
      toast.success({ title: '文章已下线', message: `${slug} 已移入草稿。` })
      if (onOpenDraft) onOpenDraft(slug)
      else onNavigate('posts')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '下线失败'
      setError(message)
      toast.error({ title: '下线失败', message })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (isDraft) {
        await deleteDraft(slug, digest, csrfToken)
      } else {
        await trashAdminArticle(slug, digest, csrfToken)
      }
      toast.success({
        title: isDraft ? '草稿已删除' : '文章已移入回收目录',
        message: slug,
      })
      onNavigate('posts')
    } catch (reason) {
      const message = reason instanceof ApiError && reason.status === 409
        ? isDraft
          ? '删除被拒绝：服务器上的草稿已变化，请重新加载。'
          : '删除被拒绝：服务器上的版本已变化，请重新加载。'
        : reason instanceof Error ? reason.message : '删除失败'
      setError(message)
      toast.error({ title: '删除失败', message })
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

  async function uploadCover(file: File) {
    setCoverUploading(true)
    toast.info({ title: '正在上传封面', message: file.name, duration: 1800 })
    try {
      const uploaded = await uploadMedia(file, csrfToken)
      setFields((previous) => (previous ? { ...previous, cover: uploaded.url } : previous))
      toast.success({
        title: '封面上传成功',
        message: `${uploaded.width}×${uploaded.height}，已转换为 WebP`,
      })
    } catch (reason) {
      toast.error({
        title: '封面上传失败',
        message: reason instanceof Error ? reason.message : '封面上传失败',
      })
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
      const message = reason instanceof Error ? reason.message : '无法读取该修订'
      setError(message)
      toast.error({ title: '无法读取修订', message })
    }
  }

  async function restoreRevision(name: string) {
    setRestoring(name)
    setRestoreConfirm(null)
    setError('')
    try {
      await restoreAdminRevision(slug, name, digest, csrfToken)
      await load({ ignoreRecovery: true })
      const revision = revisions.find((item) => item.name === name)
      toast.success({
        title: '修订已恢复',
        message: revision ? new Date(revision.modifiedAt).toLocaleString('zh-CN') : name,
      })
    } catch (reason) {
      if (reason instanceof ArticleSaveConflict) {
        const message = '恢复被拒绝：服务器上的版本已变化，请先重新加载。'
        setConflict(true)
        setError(message)
        toast.error({ title: '恢复被拒绝', message })
      } else {
        const message = reason instanceof Error ? reason.message : '恢复失败'
        setError(message)
        toast.error({ title: '恢复失败', message })
      }
    } finally {
      setRestoring('')
    }
  }

  function handleEditorNotice(message: string) {
    if (/失败|超过|不支持|过大|too large|failed/i.test(message)) {
      toast.error({ title: '图片上传失败', message })
    } else {
      toast.success({ title: '图片已上传', message })
    }
  }

  if (!fields) {
    return (
      <section className="console-main article-editor">
        <p className="eyebrow">{isDraft ? 'ARTICLE / DRAFT' : 'ARTICLE / LOADING'}</p>
        <h1>{slug}</h1>
        {status ? <p className="panel-note">{status}</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {error ? <button type="button" onClick={() => void load()}>重试</button> : null}
        {error ? <button type="button" onClick={() => onNavigate('posts')}>返回列表</button> : null}
      </section>
    )
  }

  const timeLabel = (value: number) => new Date(value).toLocaleTimeString('zh-CN')

  return (
    <section className="console-main article-editor">
      <header className="article-editor-head">
        <div>
          <p className="eyebrow">{isDraft ? 'ARTICLE / DRAFT' : 'ARTICLE / EDIT IN PLACE'}</p>
          <h1>{fields.title || slug}</h1>
        </div>
        <div className="article-editor-actions">
          {isDraft ? <span className="post-badge is-draft">草稿</span> : null}
          {dirty ? <span className="article-state is-dirty" aria-live="polite">未保存</span> : <span className="article-state" aria-live="polite">已同步</span>}
          {savedAt ? <span className="article-state">保存于 {timeLabel(savedAt)}</span> : null}
          {dirty && localBackupAt ? <span className="article-state">本地备份 {timeLabel(localBackupAt)}</span> : null}
          {isDraft ? (
            <>
              <button type="button" className="is-primary" onClick={() => void save()} disabled={busy || !dirty}>
                {busy ? '处理中…' : '保存草稿'}
              </button>
              <button type="button" onClick={() => void promotePublic()} disabled={busy}>
                {promoteConflictDigest
                  ? '确认覆盖公开文章'
                  : confirmPromote
                    ? '确认转为公开'
                    : '转为公开'}
              </button>
              <button type="button" onClick={() => void promotePrivate()} disabled={busy}>
                {showPrivateForm ? '确认转为私密' : '转为私密'}
              </button>
              <button type="button" onClick={() => onNavigate('posts')}>返回列表</button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </header>

      {error && !conflict ? <p className="form-error" role="alert">{error}</p> : null}
      {conflict ? (
        <div className="article-conflict" role="alert">
          <span>{isDraft ? '本地修改与服务器草稿版本冲突。' : '本地修改与服务器版本冲突。'}</span>
          <button type="button" onClick={() => void load({ ignoreRecovery: true })}>放弃本地修改并重新加载</button>
        </div>
      ) : null}
      {isDraft && showPrivateForm ? (
        <div className="article-private-form">
          <label htmlFor="private-reader-password">读者密码（12–256 字符）</label>
          <input
            id="private-reader-password"
            type="password"
            value={privatePassword}
            onChange={(event) => setPrivatePassword(event.target.value)}
            autoComplete="off"
            maxLength={256}
          />
          <span>写入 content/private，并按文章密码生成独立授权；读者通过 /private/{slug}/ 输入密码阅读。</span>
        </div>
      ) : null}
      {isDraft ? (
        <p className="panel-note">
          草稿可以先保存不完整的元数据；转为公开或私密前会校验标题、导语（≥ 20 字）等公开字段。保存使用 If-Match 版本校验，未保存的修改会自动备份到本机 IndexedDB。
        </p>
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
          <div className="article-body-label-group">
            <span className="article-body-label">正文 Markdown</span>
            <span className="article-upload-hint">
              {privateUpload ? '图片上传：私有媒体 /private-media/…' : '图片上传：公开媒体 /media/…'} · 支持 Ctrl+V 粘贴、拖拽或选择图片自动上传
            </span>
          </div>
          <div className="article-body-tools">
            <button
              type="button"
              className="article-upload-owner"
              aria-pressed={privateUpload}
              onClick={togglePrivateUpload}
              title="切换编辑器内图片上传的归属：公开 /media/ 或私有 /private-media/（Ctrl+V 粘贴图片也遵循此设置）"
            >
              图片上传：{privateUpload ? '私密' : '公开'}
            </button>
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
            即时渲染使用公开站渲染管线逐块呈现：点击任意内容块即可原位编辑 Markdown 并查看实时渲染，支持 ::: 自定义块与图片图注。
            双栏模式左侧为源码，右侧为完整公开版式预览，两侧按内容块锚点同步滚动。在编辑器内任意处 Ctrl+V 粘贴截图/图片（或拖入）会自动上传并插入 Markdown。
          </p>
        ) : null}
        <div
          className={`article-body-stage${fullscreen ? ' is-fullscreen' : ''}`}
          data-editor-layout={layout}
          data-single-view={layout === 'single' ? singleView : 'split'}
        >
          <NorthframeEditor
            className="article-northframe-editor"
            value={body}
            adapter={editorAdapter}
            mode={layout === 'split' ? 'split' : singleView === 'preview' ? 'preview' : 'instant'}
            onChange={setBody}
            onNotice={handleEditorNotice}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((value) => !value)}
          />
        </div>
      </div>

      {localRestored && notice ? (
        <p className="panel-note" role="status">
          {notice}
          {' '}
          <button type="button" onClick={() => void load({ ignoreRecovery: true })}>放弃本地修改并重新加载</button>
        </p>
      ) : null}

      {!isDraft ? (
        <>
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
        </>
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

      {isDraft ? (
        <footer className="article-danger">
          <div>
            <strong>删除草稿</strong>
            <p>直接删除 content/drafts/{slug}.md；不会生成公开内容，删除后不可恢复。</p>
            {confirmDelete ? (
              <div className="article-danger-confirm">
                <button type="button" onClick={() => void remove()} disabled={busy}>确认删除</button>
                <button type="button" onClick={() => setConfirmDelete(false)}>取消</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} disabled={dirty}>删除草稿</button>
            )}
            {dirty ? <span className="panel-note">先保存或重新加载后再删除。</span> : null}
          </div>
        </footer>
      ) : (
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
      )}
    </section>
  )
}
