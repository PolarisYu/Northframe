import { useEffect, useRef, useState } from 'react'
import Cherry from 'cherry-markdown/dist/cherry-markdown.core.esm.js'
import katex from 'katex'
import 'cherry-markdown/dist/cherry-markdown.min.css'
import 'katex/dist/katex.min.css'
import { generateSyntheticLongDocument } from './synthetic-document'
import { loadRecovery, saveRecovery } from './recovery'
import './cherry-workbench.css'

const CHERRY_STARTER = `# Northframe Editor Workbench

> **Synthetic content only.** This workspace exercises a mature editor without article writes or publishing.

## A complete writing surface

- **Bold**, *italic*, ~~strikethrough~~, and inline code
- Task lists, tables, links, code blocks, formulas, and Mermaid
- Outline, search/replace, fullscreen, and export

## Table example

| Module | Status | Owner |
| --- | --- | --- |
| Editor | Ready | Northframe |
| Server drafts | Disabled | API boundary |

## Code example

\`\`\`ts
export const serverWrite = false
\`\`\`

## Formula example

$$
\frac{1}{n}\sum_{i=1}^{n}x_i = \bar{x}
$$

## Mermaid example

\`\`\`mermaid
graph LR
    A[Markdown] --> B[Cherry Core]
    B --> C[Northframe UI]
    C --> D[Consistent experience]
\`\`\`

## Security fixture

<script>alert('this must never execute')</script>
`

const DEMO_IMAGE_DATA_URI = `data:image/svg+xml;base64,${globalThis.btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><rect width="800" height="450" fill="#dceef9"/><rect x="60" y="60" width="260" height="330" fill="#0078d4"/><rect x="360" y="60" width="380" height="70" fill="#151515"/><rect x="360" y="160" width="380" height="30" fill="#6b6b66"/><rect x="360" y="220" width="270" height="30" fill="#6b6b66"/><rect x="360" y="280" width="320" height="30" fill="#6b6b66"/></svg>',
)}`

type SaveKind = 'loading' | 'pending' | 'saving' | 'saved' | 'error'
type Panel = 'documents' | 'info' | null
type Theme = 'system' | 'light' | 'dark'

let mermaidRegistered = false

function preferredDarkTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function readStoredTheme(): Theme | null {
  const stored = localStorage.getItem('nf-theme')
  return stored === 'light' || stored === 'dark' ? stored : null
}

function enhanceToolbarAccessibility() {
  const toolbar = document.querySelector('#northframe-cherry-workbench .cherry-toolbar')
  if (!toolbar) return
  for (const item of toolbar.querySelectorAll<HTMLElement>('.cherry-toolbar-button[title]')) {
    item.setAttribute('role', 'button')
    item.setAttribute('tabindex', '0')
    item.setAttribute('aria-label', item.getAttribute('title') ?? '格式工具')
    if (item.dataset.northframeKeyboard === 'true') continue
    item.dataset.northframeKeyboard = 'true'
    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
  }
}

function safeResourceUrl(url: string, dataUriAllowed = false) {
  if (url.startsWith('/media/') || url.startsWith('/design/')) return url
  if (url.startsWith('/_next/static/')) return url
  if (dataUriAllowed && url === DEMO_IMAGE_DATA_URI) return url
  return ''
}

export function CherryWorkbench() {
  const cherryRef = useRef<InstanceType<typeof Cherry> | null>(null)
  const latestMarkdownRef = useRef(CHERRY_STARTER)
  const [ready, setReady] = useState(false)
  const [markdown, setMarkdown] = useState(CHERRY_STARTER)
  const [saveKind, setSaveKind] = useState<SaveKind>('loading')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('Initializing the editor and local recovery…')
  const [panel, setPanel] = useState<Panel>(null)
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme() ?? 'system')

  useEffect(() => {
    let active = true

    async function initialize() {
      const [recovery, { default: MermaidPlugin }, { default: mermaid }] = await Promise.all([
        loadRecovery().catch(() => null),
        import('cherry-markdown/dist/addons/cherry-code-block-mermaid-plugin.esm.js'),
        import('mermaid'),
      ])
      if (!active) return

      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        htmlLabels: false,
        fontFamily: 'Segoe UI Variable, Segoe UI, Noto Sans SC, sans-serif',
      })
      if (!mermaidRegistered) {
        Cherry.usePlugin(MermaidPlugin, { mermaid, mermaidAPI: mermaid })
        mermaidRegistered = true
      }

      const initialValue = recovery?.content ?? CHERRY_STARTER
      const storedTheme = readStoredTheme()
      const appliedTheme = storedTheme ?? preferredDarkTheme()
      if (storedTheme) document.documentElement.dataset.theme = storedTheme
      setTheme(storedTheme ?? 'system')
      const instance = new Cherry({
        id: 'northframe-cherry-workbench',
        value: initialValue,
        locale: 'zh_CN',
        nameSpace: 'northframe-editor-workbench',
        isPreviewOnly: false,
        externals: { katex },
        autoScrollByCursor: true,
        autoScrollByHashAfterInit: false,
        themeSettings: {
          mainTheme: appliedTheme,
          codeBlockTheme: 'dark',
          inlineCodeTheme: 'black',
          themeList: [
            { className: 'light', label: 'Northframe Light' },
            { className: 'dark', label: 'Northframe Dark' },
          ],
        },
        editor: {
          defaultModel: 'edit&preview',
          writingStyle: 'normal',
          convertWhenPaste: false,
          keyMap: 'sublime',
          keepDocumentScrollAfterInit: true,
          showSuggestList: true,
          codemirror: {
            lineNumbers: true,
          },
        },
        toolbars: {
          showToolbar: true,
          toolbar: [
            'bold', 'italic', 'strikethrough', '|',
            'h1', 'h2', 'h3', 'quote', 'list', 'checklist', '|',
            'link', 'image', 'table', 'code', 'formula', 'insert', '|',
            'undo', 'redo', 'search', 'fullScreen', 'settings',
          ],
          toolbarRight: ['wordCount', 'theme', 'export'],
          bubble: ['bold', 'italic', 'strikethrough', '|', 'size', 'color'],
          float: ['h1', 'h2', 'h3', 'checklist', 'quote', 'quickTable', 'code'],
          sidebar: false,
          toc: false,
          config: {
            searcher: { enableReplace: true },
            formula: { showLatexLive: false },
          },
        },
        engine: {
          syntax: {
            codeBlock: {
              mermaid: { showSourceToolbar: true },
            },
            mathBlock: {
              engine: 'katex',
              selfClosing: true,
              TeXDelimiter: true,
            },
            inlineMath: {
              engine: 'katex',
              selfClosing: true,
              TeXDelimiter: true,
            },
            htmlBlock: { filterStyle: true },
            panel: { enableAlign: true, enablePanel: true },
            toc: { allowMultiToc: false },
            frontMatter: {},
            aiFlowAutoClose: false,
            commentReference: false,
          },
        },
        fileUpload: (file, callback) => {
          setNotice(`Local upload simulation only: ${file.name}. No file was sent to a server.`)
          callback(DEMO_IMAGE_DATA_URI, {
            name: file.name,
            isBorder: true,
            isShadow: false,
            isRadius: false,
          })
        },
        callback: {
          afterInit: () => {
            window.setTimeout(enhanceToolbarAccessibility, 0)
          },
          afterChange: (text) => {
            latestMarkdownRef.current = text
            setMarkdown(text)
          },
          afterAsyncRender: () => {
            setNotice('Preview and asynchronous diagrams are up to date.')
          },
          urlProcessor: (url) => safeResourceUrl(url, true),
          beforeImageMounted: (_srcProp, src) => ({
            srcProp: 'data-src',
            src: safeResourceUrl(src, true),
          }),
        },
      })

      window.setTimeout(enhanceToolbarAccessibility, 0)
      cherryRef.current = instance
      latestMarkdownRef.current = initialValue
      setMarkdown(initialValue)
      setReady(true)
      setNotice(
        recovery
          ? 'Recovered the browser-only draft. Server drafts and publishing remain disabled.'
          : 'Started a synthetic draft. No real article was loaded.',
      )
    }

    initialize().catch(() => {
      if (active) {
        setSaveKind('error')
        setNotice('The editor could not be initialized. No content was sent to a server.')
      }
    })

    return () => {
      active = false
      cherryRef.current?.destroy()
      cherryRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    setSaveKind('pending')
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const updatedAt = Date.now()
      setSaveKind('saving')
      saveRecovery(latestMarkdownRef.current, updatedAt).then(() => {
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
    return () => {
      void saveRecovery(latestMarkdownRef.current).catch(() => undefined)
    }
  }, [])

  function generateDocument() {
    const content = generateSyntheticLongDocument()
    latestMarkdownRef.current = content
    setMarkdown(content)
    cherryRef.current?.setValue(content)
    setNotice('Generated a synthetic 96-section document. No real content was used.')
  }

  function cycleTheme() {
    const next: Theme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system'
    setTheme(next)
    const applied = next === 'system' ? preferredDarkTheme() : next
    if (next === 'system') {
      localStorage.removeItem('nf-theme')
      delete document.documentElement.dataset.theme
    } else {
      localStorage.setItem('nf-theme', next)
      document.documentElement.dataset.theme = next
    }
    cherryRef.current?.setTheme(applied)
    setNotice(`Theme changed to ${next === 'system' ? 'system preference' : applied}.`)
  }

  return (
    <section className="cherry-workbench" aria-label="Cherry Markdown editor workbench">
      <div className="workbench-bar">
        <div className="workbench-document">
          <span className="workbench-kicker">EDITOR WORKBENCH / LOCAL LAB</span>
          <h1>技术写作工作台</h1>
        </div>
        <div className="workbench-actions">
          <button type="button" onClick={() => setPanel(panel === 'documents' ? null : 'documents')} aria-pressed={panel === 'documents'}>文档</button>
          <button type="button" onClick={() => setPanel(panel === 'info' ? null : 'info')} aria-pressed={panel === 'info'}>信息</button>
          <button type="button" onClick={generateDocument} disabled={!ready}>生成长文</button>
          <button type="button" onClick={() => cherryRef.current?.export('markdown', 'northframe-draft.md')} disabled={!ready}>导出 MD</button>
          <button type="button" onClick={cycleTheme}>主题：{theme === 'system' ? '系统' : theme === 'dark' ? '深色' : '浅色'}</button>
        </div>
      </div>

      <div className="workbench-layout">
        {panel ? <button className="workbench-backdrop" type="button" aria-label="关闭面板" onClick={() => setPanel(null)} /> : null}
        <aside className="workbench-navigation" data-open={panel === 'documents'}>
          <div className="panel-heading"><strong>文档</strong><span>01</span></div>
          <button className="document-row is-active" type="button" onClick={() => setPanel(null)}>
            <span>当前实验草稿</span>
            <small>Markdown · 本地恢复</small>
          </button>
          <div className="panel-note">真实文章列表将在草稿 API 完成后接入，当前没有隐藏的服务器文档。</div>
        </aside>

        <div className="workbench-editor" data-ready={ready}>
          {!ready ? <div className="editor-loading" role="status">正在加载 Cherry Core 与 Mermaid…</div> : null}
          <div id="northframe-cherry-workbench" />
        </div>

        <aside className="workbench-context" data-open={panel === 'info'}>
          <div className="panel-heading"><strong>工作区信息</strong><span>LOCAL</span></div>
          <dl>
            <div><dt>编辑核心</dt><dd>Cherry 0.11.14</dd></div>
            <div><dt>渲染</dt><dd>Core + Mermaid</dd></div>
            <div><dt>本地恢复</dt><dd>IndexedDB</dd></div>
            <div><dt>服务器草稿</dt><dd>未启用</dd></div>
            <div><dt>发布</dt><dd>未启用</dd></div>
          </dl>
          <div className="panel-note">UI 使用 Northframe tokens。Cherry 不提供独立的品牌皮肤。</div>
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
        <span>服务器草稿 · 未保存</span>
      </footer>
      <p className="workbench-notice" role="status" aria-live="polite">{notice}</p>
    </section>
  )
}
