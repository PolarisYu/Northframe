import { useEffect, useMemo, useRef, useState } from 'react'
import { Editor as NorthframeEditor } from '@northframe/editor'
import './workbench.css'
import './editor-workbench.css'
import './northframe-workbench.css'
import { generateSyntheticLongDocument } from './synthetic-document'
import { previewFromMarkdown } from '../article-document'
import { ARTICLE_TEMPLATES as ARTICLE_TEMPLATE_OPTIONS, TEMPLATE_LABELS, type ArticleTemplateId } from '../article-templates'
import { EditorLayoutControl } from './layout-controls'
import {
  DraftSaveConflict,
  getDraft,
  listDrafts,
  listMedia,
  deleteMedia,
  MediaReferencedError,
  promoteDraft,
  promoteDraftPrivate,
  PromoteConflict,
  putDraft,
  uploadMedia,
  uploadPrivateMedia,
  type DraftSummary,
  type MediaEntry,
} from '../auth'
import { createNorthframeEditorAdapter } from '../northframe-editor-adapter'
import { loadRecovery, saveRecovery } from './recovery'
import {
  readLayoutEnvironment,
  readStoredLayoutPreference,
  resolveEditorLayout,
  storeLayoutPreference,
  type EditorChrome,
  type LayoutPreference,
  type ResolvedLayout,
} from './editor-layout'

const IR_STARTER = `# Northframe Editor Lab

> 基于块感知模型的即时渲染编辑工作台；此文档仅为本地合成示例。

## 即时渲染与块编辑

点击任意内容块即可原位编辑 Markdown，下方实时显示公开站渲染结果。

- **加粗**、*斜体*、~~删除线~~、\`行内代码\`
- [安全外链](https://example.com)
- 任务列表：
  - [x] 块感知 Markdown 模型
  - [ ] 真机中文输入验收

| 项目 | 状态 |
| --- | --- |
| 即时渲染 | 已验证 |
| 双栏同步滚动 | 已验证 |
| 本地恢复 | IndexedDB |

## 公式与 Mermaid

$$
E = mc^2
$$

\`\`\`mermaid
graph LR
  A[Markdown] --> B[Northframe Editor]
  B --> C[Public Template Preview]
\`\`\`

## 自定义块

:::tip 提示块
自定义 \`:::\` 指令在即时渲染和公开预览中均使用公开站渲染管线。
:::

:::gallery 合成图集
![合成插画](/demo/illustration-01.svg "合成图注")
:::
`

function readFrontMatterTemplate(markdown: string): ArticleTemplateId | '' {
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)?.[1]
  if (!front) return ''
  const value = /^template:\s*([^#\r\n]+?)\s*$/m.exec(front)?.[1]?.replace(/['"]/g, '')
  return ARTICLE_TEMPLATE_OPTIONS.includes(value as ArticleTemplateId) ? value as ArticleTemplateId : ''
}

/** Returns the rewritten document, or null when front matter is missing. */
function setFrontMatterTemplate(markdown: string, template: ArticleTemplateId): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)
  if (!match) return null
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
  const front = match[1] ?? ''
  const line = `template: ${template}`
  const updated = /^template:.*$/m.test(front)
    ? front.replace(/^template:.*$/m, line)
    : `${front}${eol}${line}`
  return `---${eol}${updated}${eol}---${eol}${markdown.slice(match[0].length)}`
}

/** Split an optional YAML front matter block from the Markdown body. */
function splitFrontMatter(markdown: string): { prefix: string; body: string } {
  const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n)?/.exec(markdown)
  if (!match) return { prefix: '', body: markdown }
  return { prefix: match[0], body: markdown.slice(match[0].length) }
}

type SaveKind = 'loading' | 'pending' | 'saving' | 'saved' | 'error'
type LeftPanel = 'documents' | 'media' | null
type RightPanel = 'info' | 'preview' | null

export function NorthframeWorkbench({ csrfToken }: { csrfToken: string }) {
  const [ready, setReady] = useState(false)
  const [markdown, setMarkdown] = useState(IR_STARTER)
  const [previewMarkdown, setPreviewMarkdown] = useState(IR_STARTER)
  const latestRef = useRef(IR_STARTER)
  const initialRef = useRef(IR_STARTER)
  const dirtyRef = useRef(false)
  const slugRef = useRef<string | null>(null)
  const baseDigestRef = useRef<string | null>(null)
  const privateUploadRef = useRef(false)
  const [currentSlug, setCurrentSlug] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [saveKind, setSaveKind] = useState<SaveKind>('loading')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('正在加载 Northframe Editor 与本地恢复…')
  const [leftPanel, setLeftPanel] = useState<LeftPanel>(null)
  const [rightPanel, setRightPanel] = useState<RightPanel>(null)
  const [initialDecision] = useState(() => resolveEditorLayout(readLayoutEnvironment(readStoredLayoutPreference())))
  const [layoutPreference, setLayoutPreference] = useState<LayoutPreference>(() => readStoredLayoutPreference())
  const [layout, setLayout] = useState<ResolvedLayout>(initialDecision.layout)
  const [chrome, setChrome] = useState<EditorChrome>(initialDecision.chrome)
  const [mobile, setMobile] = useState(initialDecision.mobile)
  const layoutRef = useRef<ResolvedLayout>(initialDecision.layout)
  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [serverSaveKind, setServerSaveKind] = useState<'idle' | 'saving' | 'saved' | 'conflict' | 'error'>('idle')
  const [serverSavedAt, setServerSavedAt] = useState<number | null>(null)
  const [newSlug, setNewSlug] = useState('')
  const [media, setMedia] = useState<MediaEntry[]>([])
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmPromote, setConfirmPromote] = useState(false)
  const [promoteConflictDigest, setPromoteConflictDigest] = useState<string | null>(null)
  const [privateUpload, setPrivateUpload] = useState(false)
  const [showPrivateForm, setShowPrivateForm] = useState(false)
  const [privatePassword, setPrivatePassword] = useState('')

  const template = readFrontMatterTemplate(markdown)
  const body = useMemo(() => splitFrontMatter(markdown).body, [markdown])
  const preview = useMemo(() => previewFromMarkdown(previewMarkdown), [previewMarkdown])
  const editorAdapter = useMemo(() => createNorthframeEditorAdapter({
    metadata: preview.metadata,
    csrfToken,
    uploadImage: async (file) => {
      const uploaded = privateUploadRef.current
        ? await uploadPrivateMedia(file, csrfToken)
        : await uploadMedia(file, csrfToken)
      const ratioSaved = Math.round((1 - uploaded.bytes / Math.max(uploaded.originalBytes, 1)) * 100)
      setNotice(`已转为 WebP（${uploaded.width}×${uploaded.height}）：${(uploaded.bytes / 1024).toFixed(0)} KB，原 ${(uploaded.originalBytes / 1024).toFixed(0)} KB，节省 ${ratioSaved}%`)
      return { url: uploaded.url, alt: file.name.replace(/[[\]]/g, ' ').trim() }
    },
  }), [preview.metadata, csrfToken])

  function setAssociation(slug: string | null, baseDigest: string | null) {
    slugRef.current = slug
    baseDigestRef.current = baseDigest
    setCurrentSlug(slug)
  }

  async function refreshDrafts() {
    try {
      setDrafts(await listDrafts())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法读取草稿列表。')
    }
  }

  async function refreshMedia() {
    try {
      const entries = await listMedia()
      setMedia(entries)
      setMediaError(null)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法读取媒体列表。')
    }
  }

  useEffect(() => {
    let active = true
    void refreshDrafts()
    loadRecovery().then((recovery) => {
      if (!active) return
      const initial = recovery?.content ?? IR_STARTER
      initialRef.current = initial
      latestRef.current = initial
      dirtyRef.current = false
      setDirty(false)
      setAssociation(recovery?.slug ?? null, recovery?.baseDigest ?? null)
      setMarkdown(initial)
      setPreviewMarkdown(initial)
      setReady(true)
      setNotice(recovery ? '已恢复本地自动保存的草稿；服务器草稿可从左侧「文档」重新打开。' : '已打开本地合成文档；新建或打开服务器草稿后才会写入服务器。')
    }).catch(() => {
      if (!active) return
      initialRef.current = IR_STARTER
      latestRef.current = IR_STARTER
      setMarkdown(IR_STARTER)
      setPreviewMarkdown(IR_STARTER)
      setReady(true)
      setNotice('本地恢复不可用，已打开合成起始文档。')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    setSaveKind('pending')
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const updatedAt = Date.now()
      setSaveKind('saving')
      saveRecovery(latestRef.current, updatedAt, {
        slug: slugRef.current,
        baseDigest: baseDigestRef.current,
      }).then(() => {
        if (cancelled) return
        setSavedAt(updatedAt)
        setSaveKind('saved')
      }).catch(() => {
        if (!cancelled) setSaveKind('error')
      })
    }, 650)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [ready, markdown])

  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewMarkdown(markdown), 180)
    return () => window.clearTimeout(timer)
  }, [markdown])

  useEffect(() => {
    function applyLayout() {
      const decision = resolveEditorLayout(readLayoutEnvironment(layoutPreference))
      setChrome(decision.chrome)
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

  function handleEditorChange(nextBody: string) {
    const { prefix } = splitFrontMatter(latestRef.current)
    handleChange(prefix + nextBody)
  }

  function handleChange(next: string) {
    latestRef.current = next
    dirtyRef.current = true
    setDirty(true)
    if (slugRef.current) {
      setServerSaveKind((previous) => previous === 'conflict' || previous === 'saving' ? previous : 'idle')
    }
    setMarkdown(next)
  }

  function replaceDocument(next: string, isDirty = false) {
    latestRef.current = next
    initialRef.current = next
    dirtyRef.current = isDirty
    setDirty(isDirty)
    setMarkdown(next)
    setPreviewMarkdown(next)
  }

  async function openDraft(slug: string, force = false) {
    if (!force && dirtyRef.current) {
      setNotice('当前文档有未保存修改。请先保存草稿或导出 MD，再切换文档。')
      return
    }
    try {
      const document = await getDraft(slug)
      setAssociation(document.slug, document.digest)
      setConfirmPromote(false)
      setPromoteConflictDigest(null)
      replaceDocument(document.content, false)
      setServerSaveKind('saved')
      setServerSavedAt(null)
      void saveRecovery(document.content, Date.now(), { slug: document.slug, baseDigest: document.digest }).catch(() => undefined)
      setNotice(`已打开服务器草稿 ${document.slug}。`)
      setLeftPanel(null)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法打开草稿。')
    }
  }

  async function createDraft() {
    const slug = newSlug.trim()
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug.length > 80) {
      setNotice('slug 需以小写字母或数字开头，只含小写字母、数字和连字符，最长 80。')
      return
    }
    if (dirtyRef.current) {
      setNotice('当前文档有未保存修改。请先保存草稿或导出 MD，再新建草稿。')
      return
    }
    try {
      const content = `---\ntitle: ${slug}\nslug: ${slug}\nsummary: 待填写摘要\npublishedAt: ${new Date().toISOString()}\ncategory: 随笔\ntemplate: metro-technical\ntags: []\ntop: 0\nvisibility: public\n---\n\n# ${slug}\n\n`
      await putDraft(slug, content, null, csrfToken)
      setNewSlug('')
      await refreshDrafts()
      await openDraft(slug, true)
    } catch (error) {
      if (error instanceof DraftSaveConflict) {
        setNotice('同名草稿已存在，请更换 slug 或从列表中打开。')
      } else {
        setNotice(error instanceof Error ? error.message : '无法新建草稿。')
      }
    }
  }

  async function saveCurrentDraft() {
    const slug = slugRef.current
    if (!slug) {
      setNotice('当前不是服务器草稿；请在左侧「文档」新建或选择草稿。')
      return
    }
    setServerSaveKind('saving')
    try {
      const content = latestRef.current
      const saved = await putDraft(slug, content, baseDigestRef.current, csrfToken)
      baseDigestRef.current = saved.digest
      initialRef.current = content
      dirtyRef.current = false
      setDirty(false)
      setMarkdown(content)
      setServerSaveKind('saved')
      setServerSavedAt(Date.now())
      setNotice(`草稿 ${slug} 已保存到服务器。`)
      await refreshDrafts()
    } catch (error) {
      if (error instanceof DraftSaveConflict) {
        setServerSaveKind('conflict')
        setNotice('保存冲突：服务器草稿已被修改。请导出 MD 后重新从列表加载。')
      } else {
        setServerSaveKind('error')
        setNotice(error instanceof Error ? error.message : '保存失败。')
      }
    }
  }

  async function promoteCurrentDraft() {
    const slug = slugRef.current
    if (!slug) {
      setNotice('当前不是服务器草稿；请先新建并保存草稿。')
      return
    }
    if (dirtyRef.current) {
      setNotice('请先保存草稿，再转为公开。')
      return
    }
    if (!confirmPromote && !promoteConflictDigest) {
      setConfirmPromote(true)
      return
    }
    setConfirmPromote(false)
    try {
      await promoteDraft(slug, csrfToken, promoteConflictDigest ?? undefined)
      setPromoteConflictDigest(null)
      setNotice(`草稿 ${slug} 已复制到公开内容目录；请到「发布」执行构建。`)
    } catch (error) {
      if (error instanceof PromoteConflict) {
        if (error.currentDigest) {
          setPromoteConflictDigest(error.currentDigest)
          setNotice('公开文章已被修改。再次点击确认覆盖公开文章。')
        } else {
          setNotice('公开文章状态已变化，请重试。')
        }
        return
      }
      setNotice(error instanceof Error ? error.message : '发布失败。')
    }
  }

  async function promoteCurrentPrivate() {
    const slug = slugRef.current
    if (!slug) {
      setNotice('当前不是服务器草稿；请先新建并保存草稿。')
      return
    }
    if (dirtyRef.current) {
      setNotice('请先保存草稿，再转为私密。')
      return
    }
    if (!showPrivateForm) {
      setShowPrivateForm(true)
      return
    }
    if (privatePassword.length < 12 || privatePassword.length > 256) {
      setNotice('私密文章密码需要 12–256 个字符。')
      return
    }
    try {
      await promoteDraftPrivate(slug, privatePassword, csrfToken)
      setShowPrivateForm(false)
      setPrivatePassword('')
      setNotice(`已生成私密文章，访问授权已绑定文章密码；读者通过 /private/${slug}/ 输入密码阅读。`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '私密发布失败。')
    }
  }

  async function removeMedia(digest: string) {
    if (confirmDelete !== digest) {
      setConfirmDelete(digest)
      return
    }
    try {
      await deleteMedia(digest, csrfToken)
      setConfirmDelete(null)
      setMediaError(null)
      setNotice('媒体文件已删除。')
      await refreshMedia()
    } catch (error) {
      setConfirmDelete(null)
      if (error instanceof MediaReferencedError) {
        const locations = error.references
          .map((reference) => `${reference.store === 'public' ? '公开内容' : '草稿'} ${reference.file}`)
          .join('、')
        setMediaError(`无法删除：仍被 ${locations || '其他内容'} 引用。`)
      } else {
        setMediaError(error instanceof Error ? error.message : '删除失败。')
      }
    }
  }

  function applyTemplate(next: ArticleTemplateId) {
    const updated = setFrontMatterTemplate(latestRef.current, next)
    if (!updated) {
      setNotice('当前文档没有 front matter；请新建服务器草稿后再设置 template 字段。')
      return
    }
    handleChange(updated)
    setPreviewMarkdown(updated)
    setNotice(`版式已设为 ${TEMPLATE_LABELS[next]}，预览已按对应公开站样式切换。`)
  }

  function togglePrivateUpload() {
    const next = !privateUploadRef.current
    privateUploadRef.current = next
    setPrivateUpload(next)
    setNotice(next
      ? '图片将上传到私有媒体根，仅在 /private-media/ 或对应私密文章授权后可访问。'
      : '图片将上传到公开媒体 /media/，可被公开访问。')
  }

  function resetStarter() {
    setAssociation(null, null)
    setServerSaveKind('idle')
    setConfirmPromote(false)
    replaceDocument(IR_STARTER, false)
    setNotice('已恢复本地合成起始文档。')
  }

  function generateDocument() {
    const content = generateSyntheticLongDocument()
    setAssociation(null, null)
    setServerSaveKind('idle')
    setConfirmPromote(false)
    replaceDocument(content, true)
    setNotice('已生成 96 节合成长文，用于性能与滚动验证；未使用任何真实内容。')
  }

  function exportMarkdown() {
    const content = dirtyRef.current ? latestRef.current : initialRef.current
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'northframe-draft.md'
    anchor.click()
    URL.revokeObjectURL(url)
    setNotice('已导出当前 Markdown 源码，未发出服务器请求。')
  }

  function changeLayoutPreference(next: LayoutPreference) {
    storeLayoutPreference(next)
    setLayoutPreference(next)
    const decision = resolveEditorLayout(readLayoutEnvironment(next))
    layoutRef.current = decision.layout
    setLayout(decision.layout)
    setChrome(decision.chrome)
    setMobile(decision.mobile)
    if (next === 'split' && decision.mobile) {
      setNotice('已选择双栏但当前是移动设备，布局即时渲染以保证可读性。')
    } else if (next === 'auto') {
      setNotice(`已切换为自动布局，当前为${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}。`)
    } else {
      setNotice(`已切换为手动布局：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '即时渲染'}。`)
    }
  }

  return (
    <section
      className={`workbench editor-workbench${fullscreen ? ' is-fullscreen' : ''}`}
      data-editor-chrome={chrome}
      data-editor-layout={layout}
      aria-label="Northframe Editor 工作台"
    >
      <div className="workbench-bar">
        <div className="workbench-document">
          <span className="eyebrow">EDITOR WORKBENCH / BLOCK INSTANT RENDERING</span>
          <h1>工作台</h1>
          <span className="workbench-document-state">
            {currentSlug ? `服务器草稿 · ${currentSlug}` : '本地合成文档'}
          </span>
        </div>
        <div className="workbench-actions">
          <button
            type="button"
            className="is-primary"
            onClick={() => void saveCurrentDraft()}
            disabled={!ready || serverSaveKind === 'saving'}
          >
            {serverSaveKind === 'saving' ? '保存中…' : '保存草稿'}
          </button>
          {serverSaveKind === 'conflict' && currentSlug ? (
            <button type="button" onClick={() => void openDraft(currentSlug, true)}>重新加载</button>
          ) : null}
          <details className="workbench-menu">
            <summary>发布 ▾</summary>
            <div className="workbench-menu-panel">
              {currentSlug ? (
                <>
                  <button type="button" onClick={() => void promoteCurrentDraft()} disabled={!ready}>
                    {promoteConflictDigest
                      ? '确认覆盖公开文章'
                      : confirmPromote
                        ? '确认转为公开'
                        : '转为公开'}
                  </button>
                  <button type="button" onClick={() => void promoteCurrentPrivate()} disabled={!ready}>
                    {showPrivateForm ? '确认转为私密…' : '转为私密'}
                  </button>
                </>
              ) : (
                <p>先保存为服务器草稿，再选择公开或私密发布。</p>
              )}
            </div>
          </details>
          <details className="workbench-menu">
            <summary>更多 ▾</summary>
            <div className="workbench-menu-panel">
              <button type="button" onClick={generateDocument} disabled={!ready}>生成超长文档</button>
              <button type="button" onClick={resetStarter} disabled={!ready}>重置起始文档</button>
              <button type="button" onClick={exportMarkdown} disabled={!ready}>导出 Markdown</button>
            </div>
          </details>
        </div>
      </div>

      <div className="workbench-panelbar">
        <div className="workbench-panel-tabs" aria-label="左侧面板">
          <button
            type="button"
            aria-pressed={leftPanel === 'documents'}
            onClick={() => setLeftPanel(leftPanel === 'documents' ? null : 'documents')}
          >
            文档
          </button>
          <button
            type="button"
            aria-pressed={leftPanel === 'media'}
            onClick={() => {
              const next = leftPanel === 'media' ? null : 'media'
              setLeftPanel(next)
              if (next === 'media') void refreshMedia()
            }}
          >
            媒体
          </button>
        </div>
        <div className="workbench-panel-tabs" aria-label="右侧面板">
          <button
            type="button"
            aria-pressed={rightPanel === 'info'}
            onClick={() => setRightPanel(rightPanel === 'info' ? null : 'info')}
          >
            信息
          </button>
          <button
            type="button"
            aria-pressed={rightPanel === 'preview'}
            onClick={() => setRightPanel(rightPanel === 'preview' ? null : 'preview')}
          >
            预览
          </button>
        </div>
      </div>

      {showPrivateForm && currentSlug ? (
        <div className="private-promote-form">
          <label htmlFor="private-reader-password">读者密码（12–256 字符）</label>
          <input
            id="private-reader-password"
            type="password"
            value={privatePassword}
            onChange={(event) => setPrivatePassword(event.target.value)}
            autoComplete="off"
            maxLength={256}
          />
          <span>写入 content/private，并按文章密码生成独立授权；读者通过 /private/{currentSlug}/ 输入密码阅读。</span>
        </div>
      ) : null}

      <div className="workbench-layout-bar">
        <span className="workbench-layout-label">编辑布局</span>
        <EditorLayoutControl
          preference={layoutPreference}
          resolvedLayout={layout}
          mobile={mobile}
          onChange={changeLayoutPreference}
          className="workbench-layout-control"
        />
      </div>

      <div className="workbench-layout">
        {leftPanel || rightPanel ? (
          <button
            className="workbench-backdrop"
            type="button"
            aria-label="关闭面板"
            onClick={() => { setLeftPanel(null); setRightPanel(null) }}
          />
        ) : null}
        <aside className="workbench-navigation" data-open={leftPanel !== null}>
          <div className="workbench-panel-head">
            <div className="workbench-panel-tabs">
              <button type="button" aria-pressed={leftPanel === 'documents'} onClick={() => setLeftPanel('documents')}>文档</button>
              <button type="button" aria-pressed={leftPanel === 'media'} onClick={() => { setLeftPanel('media'); void refreshMedia() }}>媒体</button>
            </div>
            <button className="panel-close" type="button" onClick={() => setLeftPanel(null)} aria-label="关闭左侧面板">×</button>
          </div>
          {leftPanel === 'media' ? (
            <>
              <div className="panel-heading"><strong>媒体文件</strong><span>{String(media.length).padStart(2, '0')}</span></div>
              {mediaError ? <div className="panel-note media-error" role="alert">{mediaError}</div> : null}
              {media.length === 0 ? <div className="panel-note">还没有上传媒体。编辑器内插入图片会自动压缩为 WebP。</div> : null}
              {media.map((item) => (
                <div key={item.digest} className="media-row">
                  <span title={item.url}>{item.digest.slice(0, 12)}…</span>
                  <small>{(item.bytes / 1024).toFixed(0)} KB</small>
                  <button type="button" onClick={() => void removeMedia(item.digest)}>
                    {confirmDelete === item.digest ? '确认删除？' : '删除'}
                  </button>
                </div>
              ))}
              <div className="panel-note">仅可删除未被公开文章或草稿引用的文件；被引用时返回 409 并给出位置。</div>
            </>
          ) : (
            <>
              <div className="panel-heading"><strong>服务器草稿</strong><span>{String(drafts.length).padStart(2, '0')}</span></div>
              <div className="draft-create">
                <input
                  value={newSlug}
                  onChange={(event) => setNewSlug(event.target.value)}
                  placeholder="new-draft-slug"
                  aria-label="新草稿 slug"
                  spellCheck={false}
                />
                <button type="button" onClick={() => void createDraft()}>新建</button>
              </div>
              {!currentSlug ? (
                <button className="document-row is-active" type="button">
                  <span>本地合成文档</span>
                  <small>Markdown 源 · 不写入服务器草稿</small>
                </button>
              ) : null}
              {drafts.map((draft) => (
                <button
                  key={draft.slug}
                  className={`document-row${currentSlug === draft.slug ? ' is-active' : ''}`}
                  type="button"
                  onClick={() => void openDraft(draft.slug)}
                >
                  <span>{draft.title ?? draft.slug}</span>
                  <small>{draft.slug} · {new Date(draft.modifiedAt).toLocaleDateString('zh-CN')}</small>
                </button>
              ))}
              <div className="panel-note">草稿保存在服务器 content/drafts；未保存的修改会写入本地 IndexedDB 以便下次恢复。</div>
            </>
          )}
        </aside>

        <div className="workbench-editor" data-ready={ready}>
          {!ready ? <div className="editor-loading" role="status">正在加载 Northframe Editor…</div> : null}
          {ready ? (
            <NorthframeEditor
              className="workbench-main-editor"
              value={body}
              adapter={editorAdapter}
              mode={layout === 'split' ? 'split' : 'instant'}
              onChange={handleEditorChange}
              onNotice={setNotice}
              fullscreen={fullscreen}
              onToggleFullscreen={() => setFullscreen((value) => !value)}
            />
          ) : null}
        </div>

        <aside className="workbench-context" data-open={rightPanel !== null} data-mode={rightPanel ?? 'info'}>
          <div className="workbench-panel-head">
            <div className="workbench-panel-tabs">
              <button type="button" aria-pressed={rightPanel === 'info'} onClick={() => setRightPanel('info')}>信息</button>
              <button type="button" aria-pressed={rightPanel === 'preview'} onClick={() => setRightPanel('preview')}>预览</button>
            </div>
            <button className="panel-close" type="button" onClick={() => setRightPanel(null)} aria-label="关闭右侧面板">×</button>
          </div>
          {rightPanel === 'preview' ? (
            <div className="workbench-context-preview nf-prose-preview" aria-label={`公开站渲染预览：${TEMPLATE_LABELS[preview.metadata.template]}`}>
              <NorthframeEditor
                className="workbench-preview-editor"
                value={preview.content}
                adapter={editorAdapter}
                mode="preview"
                readOnly
                onChange={() => undefined}
              />
            </div>
          ) : (
            <>
              <dl>
                <div><dt>编辑内核</dt><dd>@northframe/editor</dd></div>
                <div><dt>编辑模式</dt><dd>{layout === 'split' ? '源码 + 公开预览' : '即时渲染（块编辑）'}</dd></div>
                <div><dt>预览样式</dt><dd>{TEMPLATE_LABELS[preview.metadata.template]}</dd></div>
                <div><dt>本地恢复</dt><dd>IndexedDB</dd></div>
                <div><dt>服务器草稿</dt><dd>版本化 · If-Match</dd></div>
              </dl>
              <div className="workbench-context-form">
                <label>
                  <span>样式模板</span>
                  <select
                    className="template-select"
                    aria-label="更新版式模板"
                    value={template}
                    onChange={(event) => applyTemplate(event.target.value as ArticleTemplateId)}
                  >
                    {template === '' ? <option value="">缺少 front matter</option> : null}
                    {ARTICLE_TEMPLATE_OPTIONS.map((option) => (
                      <option key={option} value={option}>{TEMPLATE_LABELS[option]}</option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={togglePrivateUpload} aria-pressed={privateUpload}>
                  图片上传到{privateUpload ? '私密' : '公开'}
                </button>
                <p className="panel-note">即时渲染中点击任意内容块可在原位编辑 Markdown 并实时预览；双栏与右侧预览使用公开站模板渲染管线。</p>
              </div>
            </>
          )}
        </aside>
      </div>

      <footer className="workbench-statusbar">
        <span data-save-state={saveKind}>
          {saveKind === 'loading' ? '本地恢复 · 读取中' :
            saveKind === 'pending' ? '本地恢复 · 等待保存' :
            saveKind === 'saving' ? '本地恢复 · 保存中' :
            saveKind === 'error' ? '本地恢复 · 保存失败' :
            `本地恢复 · 已保存${savedAt ? ` ${new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(savedAt)}` : ''}`}
        </span>
        <span>{markdown.length.toLocaleString('zh-CN')} 字符</span>
        <span>
          {currentSlug
            ? `草稿 ${currentSlug} · ${serverSaveKind === 'saving' ? '保存中' :
              serverSaveKind === 'conflict' ? '保存冲突' :
              serverSaveKind === 'error' ? '保存失败' :
              serverSaveKind === 'idle' ? '有未保存修改' :
              serverSavedAt ? `已保存 ${new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(serverSavedAt)}` : '已同步'}`
            : `本地合成文档  ${dirty ? '· 未保存修改' : '· 未修改'}`}
        </span>
      </footer>
      <p className="workbench-notice" role="status" aria-live="polite">{notice}</p>
    </section>
  )
}
