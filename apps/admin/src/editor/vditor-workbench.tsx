import { useEffect, useRef, useState } from 'react'
import Vditor from 'vditor'
import 'vditor/dist/index.css'
import './workbench.css'
import './vditor-workbench.css'
import './preview-prose.css'
import { generateSyntheticLongDocument } from './synthetic-document'
import { Markdown } from '@northframe/ui/markdown'
import { splitDocument } from '../article-document'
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
import { loadRecovery, saveRecovery } from './recovery'
import { safePreviewHtml } from './vditor-security'
import {
  detectEol,
  normaliseVditorMarkdown,
  serializeVditorIr,
  type LuteLike,
} from './vditor-serialization'
import {
  readLayoutEnvironment,
  resolveEditorLayout,
  type EditorChrome,
  type LayoutPreference,
  type ResolvedLayout,
} from './editor-layout'
import { caretScrollDelta } from './caret-scroll'
import { syncedScrollTop } from './scroll-sync'

const IR_STARTER = `# Northframe IR Workbench

> Typora-style instant rendering workbench. This starter is a local sample document.

## 即时渲染检查

已完成且合法的 Markdown 行直接显示为正文。正在编辑或未闭合的语法会保留源码。

- **粗体**、*斜体*、~~删除线~~、\`行内代码\`
- [安全链接](https://example.com)
- 任务列表与表格

| 项目 | 状态 |
| --- | --- |
| IR | 验证中 |
| 服务器草稿 | 可保存 |

## 公式

$$
E = mc^2
$$

## Mermaid

\`\`\`mermaid
graph LR
  A[Markdown] --> B[Vditor IR]
  B --> C[Northframe]
\`\`\`

## 安全样例

> 预期：普通 HTML 正常显示；\`<script>\` 只保留源码，不执行、不显示内容。

<div class="nf-safe-sample">这段普通 HTML 会显示成正文；下面的脚本不会执行，也不会留下空框。</div>

<script>window.__vditorInjected = true</script>
`

const ARTICLE_TEMPLATE_OPTIONS = [
  'metro-technical',
  'editorial-serif',
  'swiss-research',
  'photo-journal',
  'project-log',
] as const

type ArticleTemplateId = typeof ARTICLE_TEMPLATE_OPTIONS[number]

const TEMPLATE_LABELS: Record<ArticleTemplateId, string> = {
  'metro-technical': 'Metro 技术长文',
  'editorial-serif': 'Editorial Serif',
  'swiss-research': 'Swiss Research',
  'photo-journal': 'Photo Journal',
  'project-log': 'Project Log',
}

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

/** The public renderer takes the Markdown body, never front matter. */
function previewMarkdownBody(markdown: string) {
  const document = splitDocument(markdown)
  return document ? document.body : markdown
}

type SaveKind = 'loading' | 'pending' | 'saving' | 'saved' | 'error'
type LeftPanel = 'documents' | 'media' | null
type RightPanel = 'info' | 'preview' | null
type Theme = 'system' | 'light' | 'dark'

function improveEditorAccessibility() {
  const root = document.getElementById('northframe-vditor-workbench')
  if (!root) return

  // Vditor renders some toolbar controls as bare divs with aria-label, which is
  // prohibited on a role-less element and not keyboard operable.
  root.querySelectorAll<HTMLElement>('.vditor-toolbar [data-type]').forEach((element) => {
    if (element.tagName === 'BUTTON') return
    element.setAttribute('role', 'button')
    if (!element.hasAttribute('tabindex')) element.tabIndex = 0
    if (element.dataset.nfKeyboard === 'true') return
    element.dataset.nfKeyboard = 'true'
    element.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      element.click()
    })
  })

  root.querySelector<HTMLInputElement>('input[type="file"]')
    ?.setAttribute('aria-label', '插入本地图片')
}

function preferredTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function readStoredTheme(): Theme | null {
  const stored = localStorage.getItem('nf-theme')
  return stored === 'light' || stored === 'dark' ? stored : null
}

function readStoredLayout(): LayoutPreference {
  const stored = localStorage.getItem('nf-editor-layout')
  return stored === 'single' || stored === 'split' ? stored : 'auto'
}



export function VditorWorkbench({ csrfToken }: { csrfToken: string }) {
  const csrfTokenRef = useRef(csrfToken)
  csrfTokenRef.current = csrfToken
  const vditorRef = useRef<Vditor | null>(null)
  const initialValueRef = useRef(IR_STARTER)
  // Display/recovery mirror only: Vditor's input-callback value comes from Lute
  // and can drop hard breaks. Saving/exporting must use serialiseEditor().
  const latestMarkdownRef = useRef(IR_STARTER)
  const dirtyRef = useRef(false)
  const livePreviewRef = useRef<HTMLElement | null>(null)
  const syncPreviewRef = useRef<(() => void) | null>(null)
  const selectionRangeRef = useRef<Range | null>(null)
  const [ready, setReady] = useState(false)
  const [markdown, setMarkdown] = useState(IR_STARTER)
  const [previewMarkdown, setPreviewMarkdown] = useState(IR_STARTER)
  const [fullscreen, setFullscreen] = useState(false)
  const [saveKind, setSaveKind] = useState<SaveKind>('loading')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('Initializing Vditor IR and local recovery…')
  const [leftPanel, setLeftPanel] = useState<LeftPanel>(null)
  const [rightPanel, setRightPanel] = useState<RightPanel>(null)
  const [initialDecision] = useState(() => resolveEditorLayout(readLayoutEnvironment(readStoredLayout())))
  const [layoutPreference, setLayoutPreference] = useState<LayoutPreference>(() => readStoredLayout())
  const [layout, setLayout] = useState<ResolvedLayout>(initialDecision.layout)
  const [chrome, setChrome] = useState<EditorChrome>(initialDecision.chrome)
  const layoutRef = useRef<ResolvedLayout>(initialDecision.layout)
  const editorMode = layout === 'split' ? 'sv' : 'ir'
  const mountedRef = useRef(false)
  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [currentSlug, setCurrentSlug] = useState<string | null>(null)
  const currentSlugRef = useRef<string | null>(null)
  const baseDigestRef = useRef<string | null>(null)
  const [serverSaveKind, setServerSaveKind] = useState<'idle' | 'saving' | 'saved' | 'conflict' | 'error'>('idle')
  const [serverSavedAt, setServerSavedAt] = useState<number | null>(null)
  const [newSlug, setNewSlug] = useState('')
  const [media, setMedia] = useState<MediaEntry[]>([])
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmPromote, setConfirmPromote] = useState(false)
  const [promoteConflictDigest, setPromoteConflictDigest] = useState<string | null>(null)
  const [privateUpload, setPrivateUpload] = useState(false)
  const privateUploadRef = useRef(false)
  const [template, setTemplate] = useState<ArticleTemplateId | ''>('')
  const [showPrivateForm, setShowPrivateForm] = useState(false)
  const [privatePassword, setPrivatePassword] = useState('')

  useEffect(() => {
    const onThemeChange = () => {
      const stored = readStoredTheme()
      const applied = stored ?? preferredTheme()
      vditorRef.current?.setTheme(applied === 'dark' ? 'dark' : 'classic', applied)
    }
    window.addEventListener('nf-theme-change', onThemeChange)
    return () => window.removeEventListener('nf-theme-change', onThemeChange)
  }, [])

  async function promoteCurrentPrivate() {
    const slug = currentSlugRef.current
    if (!slug) {
      setNotice('当前是本地实验文档。请先新建或选择一个服务器草稿。')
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
      setNotice('读者密码需要 12–256 个字符。')
      return
    }
    try {
      await promoteDraftPrivate(slug, privatePassword, csrfToken)
      setShowPrivateForm(false)
      setPrivatePassword('')
      setNotice(`已生成私密文章（旧授权已吊销）。读者访问 /private/${slug}/ 并输入密码即可阅读。`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '私密发布失败。')
    }
  }

  useEffect(() => {
    setTemplate(readFrontMatterTemplate(markdown))
  }, [markdown])

  function applyTemplate(next: ArticleTemplateId) {
    const current = dirtyRef.current ? serialiseEditor() : latestMarkdownRef.current
    const updated = setFrontMatterTemplate(current, next)
    if (!updated) {
      setNotice('当前文档没有 front matter。新建服务器草稿会自动包含完整的元数据与 template 字段。')
      return
    }
    dirtyRef.current = true
    latestMarkdownRef.current = updated
    setMarkdown(updated)
    setPreviewMarkdown(updated)
    vditorRef.current?.setValue(updated)
    setNotice(`版式已设为 ${TEMPLATE_LABELS[next]}。发布后该文章会使用对应排版。`)
  }

  function togglePrivateUpload() {
    const next = !privateUploadRef.current
    privateUploadRef.current = next
    setPrivateUpload(next)
    setNotice(next
      ? '图片将上传到私有媒体库，并插入 /private-media/ 路径；只有引用它的私密文章在授权后可访问。'
      : '图片将上传到公开媒体库 /media/，公开可访问。')
  }

  async function promoteCurrentDraft() {
    const slug = currentSlugRef.current
    if (!slug) {
      setNotice('当前是本地实验文档。请先新建或选择一个服务器草稿。')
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
      setNotice(`草稿 ${slug} 已复制到公开内容根。到权限概览执行“发布站点”即可构建上线。`)
    } catch (error) {
      if (error instanceof PromoteConflict) {
        if (error.currentDigest) {
          setPromoteConflictDigest(error.currentDigest)
          setNotice('线上已存在同名文章。再次点击“确认覆盖公开文章”会先保存线上修订快照，再覆盖为当前草稿内容。')
        } else {
          setNotice('公开文章状态已变化，请重试。')
        }
        return
      }
      setNotice(error instanceof Error ? error.message : '公开失败。')
    }
  }

  async function refreshMedia() {
    try {
      setMedia(await listMedia())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法加载媒体列表。')
    }
  }

  async function removeMedia(digest: string) {
    // Two-step inline confirmation instead of a native confirm() dialog.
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
          .map((reference) => `${reference.store === 'public' ? '公开文章' : '草稿'} ${reference.file}`)
          .join('、')
        setMediaError(`无法删除：仍被 ${locations || '现有内容'} 引用。`)
      } else {
        setMediaError(error instanceof Error ? error.message : '删除失败。')
      }
    }
  }

  function setAssociation(slug: string | null, baseDigest: string | null) {
    currentSlugRef.current = slug
    baseDigestRef.current = baseDigest
    setCurrentSlug(slug)
  }

  async function refreshDrafts() {
    try {
      setDrafts(await listDrafts())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法加载服务器草稿列表。')
    }
  }

  useEffect(() => {
    let active = true
    const firstMount = !mountedRef.current
    setReady(false)

    async function startEditor() {
      let recovery: Awaited<ReturnType<typeof loadRecovery>> = null
      let initialValue = latestMarkdownRef.current
      if (firstMount) {
        recovery = await loadRecovery().catch(() => null)
        initialValue = recovery?.content ?? IR_STARTER
        initialValueRef.current = initialValue
        latestMarkdownRef.current = initialValue
        setAssociation(recovery?.slug ?? null, recovery?.baseDigest ?? null)
      }
      if (!active) return

      const storedTheme = readStoredTheme()
      const appliedTheme = storedTheme ?? preferredTheme()
      if (storedTheme) document.documentElement.dataset.theme = storedTheme

      const vditor = new Vditor('northframe-vditor-workbench', {
        value: initialValue,
        mode: editorMode,
        lang: 'zh_CN',
        height: '100%',
        minHeight: 620,
        placeholder: '开始写作。已完成且合法的 Markdown 会自动渲染为正文。',
        theme: appliedTheme === 'dark' ? 'dark' : 'classic',
        icon: 'ant',
        cdn: '/vendor/vditor',
        cache: { enable: false },
        typewriterMode: false,
        toolbarConfig: { pin: true },
        counter: {
          enable: true,
          type: 'text',
        },
        outline: { enable: false, position: 'left' },
        toolbar: [
          'headings', 'bold', 'italic', 'strike', '|',
          'list', 'ordered-list', 'check', 'quote', '|',
          'code', 'inline-code', 'link', 'upload', 'table', '|',
          'undo', 'redo', '|',
          'preview', 'fullscreen',
        ],
        preview: {
          delay: 250,
          maxWidth: 760,
          // Start hidden; `after` switches to split when the resolved layout
          // calls for it. Keeping the initial option at "editor" avoids
          // setPreviewMode() returning early without showing the pane.
          mode: 'editor',
          theme: { current: appliedTheme, path: '/vendor/vditor/dist/css/content-theme' },
          hljs: { enable: true, lineNumber: true, style: 'github-dark' },
          markdown: {
            sanitize: true,
            inlineMath: true,
            gfmAutoLink: false,
            codeBlockPreview: true,
            mathBlockPreview: true,
            toc: true,
            footnotes: true,
          },
          math: { engine: 'KaTeX' },
          transform: safePreviewHtml,
        },
        link: { isOpen: false },
        image: { isPreview: false },
        upload: {
          max: 12 * 1024 * 1024,
          accept: 'image/jpeg,image/png,image/webp,image/avif,image/gif',
          multiple: false,
          filename: (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_'),
          validate: (files) => {
            const file = files[0]
            if (!file || !/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) {
              return 'Only JPEG, PNG, WebP, AVIF, or static GIF images are allowed.'
            }
            if (file.size > 12 * 1024 * 1024) return 'Image must be 12 MiB or smaller.'
            return true
          },
          handler: async (files) => {
            const file = files[0]
            if (!file) return 'No image selected'
            if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) {
              return 'Only JPEG, PNG, WebP, AVIF, or static GIF images are allowed.'
            }
            if (file.size > 12 * 1024 * 1024) return 'Image must be 12 MiB or smaller.'

            setNotice(`正在压缩并上传 ${file.name}…`)
            try {
              const uploaded = privateUploadRef.current
                ? await uploadPrivateMedia(file, csrfTokenRef.current)
                : await uploadMedia(file, csrfTokenRef.current)
              const editor = document.querySelector<HTMLElement>('#northframe-vditor-workbench .vditor-ir > pre.vditor-reset')
              const selection = window.getSelection()
              const saved = selectionRangeRef.current
              const savedContainer = saved?.startContainer
              const savedElement = savedContainer
                ? savedContainer.nodeType === Node.ELEMENT_NODE
                  ? savedContainer as Element
                  : savedContainer.parentElement
                : null
              const savedIsProse = Boolean(
                saved &&
                editor?.contains(saved.startContainer) &&
                !savedElement?.closest('code, [data-type="code-block"], [data-type="math-block"], [data-type="html-block"]'),
              )
              if (editor && selection) {
                if (saved && savedIsProse) {
                  selection.removeAllRanges()
                  selection.addRange(saved)
                } else {
                  const range = document.createRange()
                  range.selectNodeContents(editor)
                  range.collapse(false)
                  selection.removeAllRanges()
                  selection.addRange(range)
                }
                editor.focus()
              }
              const alt = file.name.replace(/[[\]]/g, '')
              vditorRef.current?.insertMD(`\n![${alt}](${uploaded.url})\n`)
              dirtyRef.current = true
              const current = vditorRef.current?.getValue()
              if (current) {
                latestMarkdownRef.current = normaliseVditorMarkdown(current)
                setMarkdown(latestMarkdownRef.current)
              }

              const ratioSaved = Math.round((1 - uploaded.bytes / Math.max(uploaded.originalBytes, 1)) * 100)
              setNotice(
                `已转换为 WebP：${uploaded.width}×${uploaded.height}，` +
                `${(uploaded.bytes / 1024).toFixed(0)} KB（原 ${(uploaded.originalBytes / 1024).toFixed(0)} KB，节省 ${ratioSaved}%）`,
              )
              return ''
            } catch (error) {
              const message = error instanceof Error ? error.message : 'Image upload failed.'
              setNotice(message)
              return message
            }
          },
        },
        after: () => {
          if (!active) return
          vditorRef.current = vditor
          if (!mountedRef.current) dirtyRef.current = false
          mountedRef.current = true
          // The split preview is our React public-prose renderer, not Vditor's
          // Lute preview. Keep Vditor's internal preview pane hidden in all modes.
          vditor.setPreviewMode('editor')
          // Replace Vditor's native fullscreen with a shell-level fullscreen so
          // the source and public-site preview panes stay visible together.
          const root = document.getElementById('northframe-vditor-workbench')
          const fullscreenButton = root?.querySelector<HTMLElement>('.vditor-toolbar [data-type="fullscreen"]')
          fullscreenButton?.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopImmediatePropagation()
            setFullscreen((value) => !value)
          }, true)
          // The eye button toggles the shared public-prose preview panel rather
          // than Vditor's Lute preview, which does not understand directives.
          const previewButton = root?.querySelector<HTMLElement>('.vditor-toolbar [data-type="preview"]')
          previewButton?.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopImmediatePropagation()
            setRightPanel((panel) => panel === 'preview' ? null : 'preview')
          }, true)
          if (import.meta.env.DEV) {
            const debugWindow = window as Window & {
              __nfVditor?: Vditor
              __nfSerialize?: () => string
            }
            debugWindow.__nfVditor = vditor
            debugWindow.__nfSerialize = serialiseEditor
          }
          const normalisedInitial = normaliseVditorMarkdown(initialValue)
          setMarkdown(normalisedInitial)
          setPreviewMarkdown(normalisedInitial)
          improveEditorAccessibility()
          setReady(true)
          setNotice(
            firstMount
              ? recovery
                ? '已恢复浏览器本地草稿；服务器草稿仍可在“文档”面板中打开。'
                : '已打开本地实验文档；新建或打开服务器草稿后可保存并发布。'
              : '编辑器布局已切换，当前 Markdown 内容已保留。',
          )
        },
        input: (value) => {
          dirtyRef.current = true
          if (currentSlugRef.current) {
            // Keep conflict/saving visible until an explicit reload or a
            // successful save; Vditor can emit input while re-rendering.
            setServerSaveKind((previous) => previous === 'conflict' || previous === 'saving' ? previous : 'idle')
          }
          const normalised = normaliseVditorMarkdown(value)
          latestMarkdownRef.current = normalised
          setMarkdown(normalised)
        },
      })
    }

    startEditor().catch(() => {
      if (active) {
        setSaveKind('error')
        setNotice('The editor could not be initialized. No content was sent to a server.')
      }
    })

    return () => {
      active = false
      if (vditorRef.current) {
        // Capture the current source before switching between IR and SV modes.
        latestMarkdownRef.current = serialiseEditor()
        if (dirtyRef.current) {
          void saveRecovery(latestMarkdownRef.current, Date.now(), {
            slug: currentSlugRef.current,
            baseDigest: baseDigestRef.current,
          }).catch(() => undefined)
        }
      }
      vditorRef.current?.destroy()
      vditorRef.current = null
    }
  }, [editorMode])

  useEffect(() => {
    function applyLayout() {
      const decision = resolveEditorLayout(readLayoutEnvironment(layoutPreference))
      setChrome(decision.chrome)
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
    if (!ready) return
    const editor = document.querySelector<HTMLElement>('#northframe-vditor-workbench .vditor-ir > pre.vditor-reset')
    if (!editor) return
    const editorElement: HTMLElement = editor

    function rememberSelection() {
      const selection = window.getSelection()
      if (!selection || selection.rangeCount === 0) return
      const range = selection.getRangeAt(0)
      if (!editorElement.contains(range.startContainer)) return
      selectionRangeRef.current = range.cloneRange()
    }

    document.addEventListener('selectionchange', rememberSelection)
    return () => document.removeEventListener('selectionchange', rememberSelection)
  }, [ready])

  useEffect(() => {
    if (!ready || chrome !== 'compact') return
    const root = document.getElementById('northframe-vditor-workbench')
    const editable = root?.querySelector<HTMLElement>('.vditor-ir > pre.vditor-reset')
    if (!editable) return
    const editorElement: HTMLElement = editable

    let cancelled = false
    const burstTimers: number[] = []
    let selectionTimer: number | null = null
    let inputTimer: number | null = null

    function clearBurst() {
      for (const id of burstTimers) window.clearTimeout(id)
      burstTimers.length = 0
    }

    function ensureCaretVisible() {
      if (cancelled) return
      const selection = window.getSelection()
      if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return
      const range = selection.getRangeAt(0)
      if (!editorElement.contains(range.startContainer)) return

      const container = range.startContainer
      const element = container.nodeType === Node.ELEMENT_NODE
        ? container as Element
        : container.parentElement
      const block = element?.closest('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,pre,div') ?? element
      const caret = range.getBoundingClientRect()
      const target = caret && (caret.width > 0 || caret.height > 0)
        ? caret
        : block?.getBoundingClientRect() ?? caret
      if (!target) return

      // In normal mobile mode the page scrolls; Vditor fullscreen turns the IR
      // <pre> into its own scroll container, so window.scrollBy does nothing.
      let scrollContainer: HTMLElement | null = null
      let ancestor = block?.parentElement ?? null
      while (ancestor && ancestor !== document.body) {
        const style = getComputedStyle(ancestor)
        if (/(auto|scroll)/.test(style.overflowY) && ancestor.scrollHeight > ancestor.clientHeight + 1) {
          scrollContainer = ancestor
          break
        }
        ancestor = ancestor.parentElement
      }

      const viewport = window.visualViewport
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
      const toolbarHeight = document.querySelector<HTMLElement>('.vditor-toolbar')
        ?.getBoundingClientRect().height ?? 0
      const containerRect = scrollContainer?.getBoundingClientRect()
      const top = Math.max(viewportTop, containerRect?.top ?? viewportTop)
      const bottom = Math.min(viewportBottom - toolbarHeight, containerRect?.bottom ?? viewportBottom)
      const bounds = { top, bottom, height: Math.max(bottom - top, 1) }
      const delta = caretScrollDelta(target, bounds, 12)
      if (Math.abs(delta) > 2) {
        if (scrollContainer) scrollContainer.scrollBy(0, delta)
        else window.scrollBy(0, delta)
      }
    }

    function scheduleBurst() {
      clearBurst()
      // The soft keyboard animates in over several hundred milliseconds.
      for (const delay of [60, 280, 650]) {
        burstTimers.push(window.setTimeout(() => {
          window.requestAnimationFrame(ensureCaretVisible)
        }, delay))
      }
    }

    function onSelectionChange() {
      if (selectionTimer) window.clearTimeout(selectionTimer)
      selectionTimer = window.setTimeout(() => {
        selectionTimer = null
        window.requestAnimationFrame(ensureCaretVisible)
      }, 80)
    }

    function onInput() {
      if (inputTimer) window.clearTimeout(inputTimer)
      inputTimer = window.setTimeout(() => {
        inputTimer = null
        window.requestAnimationFrame(ensureCaretVisible)
      }, 120)
    }

    const toolbar = document.querySelector<HTMLElement>('.vditor-toolbar')

    editable.addEventListener('focus', scheduleBurst)
    editable.addEventListener('click', scheduleBurst)
    editable.addEventListener('input', onInput)
    toolbar?.addEventListener('click', scheduleBurst)
    document.addEventListener('selectionchange', onSelectionChange)
    window.addEventListener('orientationchange', scheduleBurst)
    window.visualViewport?.addEventListener('resize', scheduleBurst)

    return () => {
      cancelled = true
      clearBurst()
      if (selectionTimer) window.clearTimeout(selectionTimer)
      if (inputTimer) window.clearTimeout(inputTimer)
      editable.removeEventListener('focus', scheduleBurst)
      editable.removeEventListener('click', scheduleBurst)
      editable.removeEventListener('input', onInput)
      toolbar?.removeEventListener('click', scheduleBurst)
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('orientationchange', scheduleBurst)
      window.visualViewport?.removeEventListener('resize', scheduleBurst)
    }
  }, [ready, chrome])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    setSaveKind('pending')
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const updatedAt = Date.now()
      const content = serialiseEditor()
      latestMarkdownRef.current = content
      setSaveKind('saving')
      saveRecovery(content, updatedAt, {
        slug: currentSlugRef.current,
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
    void refreshDrafts()
  }, [])

  // Debounce the public renderer slightly while keeping the source state instant.
  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewMarkdown(markdown), 180)
    return () => window.clearTimeout(timer)
  }, [markdown])

  // Close publish/more menus on outside click, sibling open, action or Escape.
  useEffect(() => {
    const closeAll = () => {
      document.querySelectorAll<HTMLDetailsElement>('.vditor-workbench .workbench-menu[open]').forEach((details) => {
        details.open = false
      })
    }
    const onClick = (event: globalThis.MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target) {
        closeAll()
        return
      }
      const summary = target.closest('.vditor-workbench .workbench-menu > summary')
      if (summary) {
        const current = summary.parentElement
        document.querySelectorAll<HTMLDetailsElement>('.vditor-workbench .workbench-menu[open]').forEach((details) => {
          if (details !== current) details.open = false
        })
        return
      }
      const action = target.closest('.vditor-workbench .workbench-menu-panel button')
      if (action) {
        action.closest('details')?.removeAttribute('open')
        return
      }
      if (!target.closest('.vditor-workbench .workbench-menu')) closeAll()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAll()
    }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // Fullscreen covers the whole console shell; Escape exits and restores scroll.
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

  useEffect(() => {
    const root = document.getElementById('northframe-vditor-workbench')
    const use = root?.querySelector('[data-type="fullscreen"] use')
    if (use) {
      const href = fullscreen ? '#vditor-icon-contract' : '#vditor-icon-fullscreen'
      use.setAttribute('href', href)
      use.setAttribute('xlink:href', href)
    }
    root?.querySelector('[data-type="preview"]')
      ?.classList.toggle('vditor-menu--current', rightPanel === 'preview')
  }, [fullscreen, rightPanel, ready, layout])

  // Keep the split source and public-prose preview vertically aligned.
  useEffect(() => {
    if (!ready || layout !== 'split') return
    const root = document.getElementById('northframe-vditor-workbench')
    const source = root?.querySelector<HTMLTextAreaElement>('textarea.vditor-sv')
      ?? root?.querySelector<HTMLElement>('.vditor-sv')
    const preview = livePreviewRef.current
    if (!source || !preview) return

    let lock: 'source' | 'preview' | null = null
    let unlockTimer: number | null = null
    const unlockSoon = () => {
      if (unlockTimer !== null) window.clearTimeout(unlockTimer)
      unlockTimer = window.setTimeout(() => {
        lock = null
        unlockTimer = null
      }, 48)
    }
    const syncFromSource = () => {
      if (lock === 'preview') return
      lock = 'source'
      const top = syncedScrollTop(
        source.scrollTop,
        source.scrollHeight,
        source.clientHeight,
        preview.scrollHeight,
        preview.clientHeight,
      )
      if (Math.abs(preview.scrollTop - top) > 1) preview.scrollTop = top
      unlockSoon()
    }
    const syncFromPreview = () => {
      if (lock === 'source') return
      lock = 'preview'
      const top = syncedScrollTop(
        preview.scrollTop,
        preview.scrollHeight,
        preview.clientHeight,
        source.scrollHeight,
        source.clientHeight,
      )
      if (Math.abs(source.scrollTop - top) > 1) source.scrollTop = top
      unlockSoon()
    }
    source.addEventListener('scroll', syncFromSource, { passive: true })
    preview.addEventListener('scroll', syncFromPreview, { passive: true })
    syncPreviewRef.current = syncFromSource
    syncFromSource()
    return () => {
      source.removeEventListener('scroll', syncFromSource)
      preview.removeEventListener('scroll', syncFromPreview)
      if (unlockTimer !== null) window.clearTimeout(unlockTimer)
      syncPreviewRef.current = null
    }
  }, [ready, layout, fullscreen])

  // Re-align after the preview re-renders taller/shorter content.
  useEffect(() => {
    if (layout !== 'split') return
    const frame = window.requestAnimationFrame(() => syncPreviewRef.current?.())
    return () => window.cancelAnimationFrame(frame)
  }, [previewMarkdown, layout])

  function serialiseEditor() {
    const internals = vditorRef.current as unknown as {
      vditor?: { lute?: LuteLike; ir?: { element?: HTMLPreElement } }
    } | null
    const element = internals?.vditor?.ir?.element
    const lute = internals?.vditor?.lute
    const mode = vditorRef.current?.getCurrentMode()
    let content: string
    if (mode === 'ir' && element && lute) {
      try {
        content = serializeVditorIr(element.innerHTML, lute)
      } catch {
        // Fall through to Vditor's public serialiser.
        content = normaliseVditorMarkdown(vditorRef.current?.getValue() ?? latestMarkdownRef.current)
      }
    } else {
      content = normaliseVditorMarkdown(vditorRef.current?.getValue() ?? latestMarkdownRef.current)
    }
    const eol = detectEol(initialValueRef.current)
    return eol === '\n' ? content : content.replace(/\n/g, eol)
  }

  async function openDraft(slug: string, force = false) {
    if (!force && dirtyRef.current) {
      setNotice('当前文档有未保存修改。请先保存草稿或导出 MD，再切换文档。')
      return
    }
    try {
      const document = await getDraft(slug)
      initialValueRef.current = document.content
      latestMarkdownRef.current = document.content
      dirtyRef.current = false
      setAssociation(document.slug, document.digest)
      setConfirmPromote(false)
      setPromoteConflictDigest(null)
      const normalisedDocument = normaliseVditorMarkdown(document.content)
      setMarkdown(normalisedDocument)
      setPreviewMarkdown(normalisedDocument)
      vditorRef.current?.setValue(document.content)
      setServerSaveKind('saved')
      setServerSavedAt(null)
      void saveRecovery(document.content, Date.now(), {
        slug: document.slug,
        baseDigest: document.digest,
      }).catch(() => undefined)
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
      // Complete public metadata up front so promotion never needs implicit dates.
      const content = `---\ntitle: ${slug}\nslug: ${slug}\nsummary: 待补充摘要\npublishedAt: ${new Date().toISOString()}\ncategory: 随笔\ntemplate: metro-technical\ntags: []\ntop: 0\nvisibility: public\n---\n\n# ${slug}\n\n`
      await putDraft(slug, content, null, csrfToken)
      setNewSlug('')
      await refreshDrafts()
      await openDraft(slug, true)
    } catch (error) {
      if (error instanceof DraftSaveConflict) {
        setNotice('同名草稿已存在。请更换 slug，或直接从列表打开它。')
      } else {
        setNotice(error instanceof Error ? error.message : '无法创建草稿。')
      }
    }
  }

  async function saveCurrentDraft() {
    const slug = currentSlugRef.current
    if (!slug) {
      setNotice('当前是本地实验文档。请先在文档面板新建或选择一个服务器草稿。')
      return
    }
    if (!vditorRef.current) return
    setServerSaveKind('saving')
    try {
      const content = serialiseEditor()
      const saved = await putDraft(slug, content, baseDigestRef.current, csrfToken)
      baseDigestRef.current = saved.digest
      initialValueRef.current = content
      latestMarkdownRef.current = content
      dirtyRef.current = false
      setMarkdown(content)
      setServerSaveKind('saved')
      setServerSavedAt(Date.now())
      setConfirmPromote(false)
      setNotice(`草稿 ${slug} 已保存到服务器。`)
      void refreshDrafts()
    } catch (error) {
      if (error instanceof DraftSaveConflict) {
        setServerSaveKind('conflict')
        setNotice('保存冲突：服务器上的草稿已被修改。可先导出 MD 保留本地版本，再点击“重新加载”获取服务器版本。')
      } else {
        setServerSaveKind('error')
        setNotice(error instanceof Error ? error.message : '保存失败。')
      }
    }
  }

  function resetStarter() {
    initialValueRef.current = IR_STARTER
    latestMarkdownRef.current = IR_STARTER
    dirtyRef.current = false
    // Lab documents are never associated with a real server draft.
    setAssociation(null, null)
    setServerSaveKind('idle')
    setConfirmPromote(false)
    setMarkdown(IR_STARTER)
    setPreviewMarkdown(IR_STARTER)
    vditorRef.current?.setValue(IR_STARTER)
    setNotice('Restored the synthetic starter document. No real article was loaded.')
  }

  function generateDocument() {
    const content = generateSyntheticLongDocument()
    // setValue() does not fire Vditor's input callback, so mark the document
    // dirty explicitly; otherwise "导出 MD" would export the stale starter.
    dirtyRef.current = true
    setAssociation(null, null)
    setServerSaveKind('idle')
    setConfirmPromote(false)
    latestMarkdownRef.current = content
    setMarkdown(content)
    setPreviewMarkdown(content)
    vditorRef.current?.setValue(content)
    setNotice('Generated a synthetic 96-section IR document. No real content was used.')
  }

  function exportMarkdown() {
    if (!vditorRef.current) return
    // Untouched documents keep their exact original bytes; Vditor's Lute
    // serialiser only runs after a real edit.
    const content = dirtyRef.current ? serialiseEditor() : initialValueRef.current
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'northframe-ir-draft.md'
    anchor.click()
    URL.revokeObjectURL(url)
    setNotice('Exported the local Markdown source. No server request was made.')
  }

  function cycleLayout() {
    const next: LayoutPreference =
      layoutPreference === 'auto' ? 'single' : layoutPreference === 'single' ? 'split' : 'auto'
    localStorage.setItem('nf-editor-layout', next)
    setLayoutPreference(next)

    const decision = resolveEditorLayout(readLayoutEnvironment(next))
    layoutRef.current = decision.layout
    setLayout(decision.layout)
    setChrome(decision.chrome)

    if (next === 'split' && decision.mobile) {
      setNotice('已选择双栏，但此设备保持单栏以保证可读性。')
    } else {
      setNotice(`布局已切换：${decision.layout === 'split' ? '双栏（源码 + 预览）' : '单栏（即时渲染）'}。`)
    }
  }

  return (
    <section
      className={`workbench vditor-workbench${fullscreen ? ' is-fullscreen' : ''}`}
      data-editor-chrome={chrome}
      data-editor-layout={layout}
      aria-label="Vditor instant-rendering workbench"
    >
      <div className="workbench-bar">
        <div className="workbench-document">
          <span className="eyebrow">EDITOR WORKBENCH / INSTANT RENDERING</span>
          <h1>写作台</h1>
          <span className="workbench-document-state">
            {currentSlug ? `服务器草稿 · ${currentSlug}` : '本地实验文档'}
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
                        ? '确认转为公开？'
                        : '转为公开'}
                  </button>
                  <button type="button" onClick={() => void promoteCurrentPrivate()} disabled={!ready}>
                    {showPrivateForm ? '确认转为私密？' : '转为私密'}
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
              <button type="button" onClick={generateDocument} disabled={!ready}>生成长文</button>
              <button type="button" onClick={resetStarter} disabled={!ready}>重置样例</button>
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
          <span>将写入 content/private 并吊销该文章的旧授权；读者在 /private/{currentSlug}/ 输入密码阅读。</span>
        </div>
      ) : null}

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
              <button
                type="button"
                aria-pressed={leftPanel === 'documents'}
                onClick={() => setLeftPanel('documents')}
              >
                文档
              </button>
              <button
                type="button"
                aria-pressed={leftPanel === 'media'}
                onClick={() => { setLeftPanel('media'); void refreshMedia() }}
              >
                媒体
              </button>
            </div>
            <button className="panel-close" type="button" onClick={() => setLeftPanel(null)} aria-label="关闭左侧面板">×</button>
          </div>
          {leftPanel === 'media' ? (
            <>
              <div className="panel-heading"><strong>媒体文件</strong><span>{String(media.length).padStart(2, '0')}</span></div>
              {mediaError ? <div className="panel-note media-error" role="alert">{mediaError}</div> : null}
              {media.length === 0 ? <div className="panel-note">还没有上传媒体。编辑器工具栏的图片上传会自动压缩为 WebP。</div> : null}
              {media.map((item) => (
                <div key={item.digest} className="media-row">
                  <span title={item.url}>{item.digest.slice(0, 12)}…</span>
                  <small>{(item.bytes / 1024).toFixed(0)} KB</small>
                  <button type="button" onClick={() => void removeMedia(item.digest)}>
                    {confirmDelete === item.digest ? '确认删除？' : '删除'}
                  </button>
                </div>
              ))}
              <div className="panel-note">仅允许删除未被公开文章或草稿引用的文件；被引用时返回 409 与引用位置。</div>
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
                  <span>本地实验文档</span>
                  <small>Markdown · 未关联服务器草稿</small>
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
              <div className="panel-note">草稿保存在服务器 content/drafts；未保存修改会先写入浏览器本地恢复。</div>
            </>
          )}
        </aside>

        <div className="workbench-editor" data-ready={ready}>
          {!ready ? <div className="editor-loading" role="status">正在加载 Vditor IR…</div> : null}
          <div id="northframe-vditor-workbench" />
          {layout === 'split' ? (
            <section
              className="workbench-live-preview nf-prose-preview"
              ref={livePreviewRef}
              aria-label="公开站渲染预览"
            >
              <Markdown>{previewMarkdownBody(previewMarkdown)}</Markdown>
            </section>
          ) : null}
        </div>

        <aside className="workbench-context" data-open={rightPanel !== null} data-mode={rightPanel ?? 'info'}>
          <div className="workbench-panel-head">
            <div className="workbench-panel-tabs">
              <button
                type="button"
                aria-pressed={rightPanel === 'info'}
                onClick={() => setRightPanel('info')}
              >
                信息
              </button>
              <button
                type="button"
                aria-pressed={rightPanel === 'preview'}
                onClick={() => setRightPanel('preview')}
              >
                预览
              </button>
            </div>
            <button className="panel-close" type="button" onClick={() => setRightPanel(null)} aria-label="关闭右侧面板">×</button>
          </div>
          {rightPanel === 'preview' ? (
            <div className="structured-preview-body nf-prose-preview" aria-label="公开站渲染预览">
              <Markdown>{previewMarkdownBody(previewMarkdown)}</Markdown>
            </div>
          ) : (
            <>
              <dl>
                <div><dt>编辑核心</dt><dd>Vditor 4.0.1</dd></div>
                <div><dt>编辑模式</dt><dd>Instant Rendering</dd></div>
                <div><dt>本地恢复</dt><dd>IndexedDB</dd></div>
                <div><dt>服务器草稿</dt><dd>版本化 · If-Match</dd></div>
              </dl>
              <div className="workbench-context-form">
                <label>
                  <span>版式模板</span>
                  <select
                    className="template-select"
                    aria-label="文章版式模板"
                    value={template}
                    onChange={(event) => applyTemplate(event.target.value as ArticleTemplateId)}
                  >
                    {template === '' ? <option value="">（缺少 front matter）</option> : null}
                    {ARTICLE_TEMPLATE_OPTIONS.map((option) => (
                      <option key={option} value={option}>{TEMPLATE_LABELS[option]}</option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={togglePrivateUpload} aria-pressed={privateUpload}>
                  图片归属：{privateUpload ? '私密' : '公开'}
                </button>
                <p className="panel-note">已完成语法直接显示正文；未完成语法保留源码。</p>
              </div>
            </>
          )}
        </aside>
      </div>

      <footer className="workbench-statusbar">
        <span data-save-state={saveKind}>
          {saveKind === 'loading' ? '本地恢复 · 加载中' :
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
            : '服务器草稿 · 本地实验文档'}
        </span>
        <button
          type="button"
          className="statusbar-action"
          onClick={cycleLayout}
          aria-label={`编辑器布局：${layoutPreference === 'auto' ? '自动' : layoutPreference === 'single' ? '单栏' : '双栏'}`}
        >
          布局：{layoutPreference === 'auto' ? '自动' : layoutPreference === 'single' ? '单栏' : '双栏'}
        </button>
      </footer>
      <p className="workbench-notice" role="status" aria-live="polite">{notice}</p>
    </section>
  )
}
