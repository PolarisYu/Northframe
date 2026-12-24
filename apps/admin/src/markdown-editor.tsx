import { useEffect, useId, useRef } from 'react'
import Vditor from 'vditor'
import 'vditor/dist/index.css'
import './editor/vditor-workbench.css'
import './editor/article-ir-templates.css'
import { uploadMedia } from './auth'
import {
  detectEol,
  normaliseVditorMarkdown,
  serializeVditorIr,
  type LuteLike,
} from './editor/vditor-serialization'
import { safePreviewHtml } from './editor/vditor-security'

function updateFullscreenIcon(containerId: string, fullscreen: boolean) {
  const root = document.getElementById(containerId)
  const use = root?.querySelector('[data-type="fullscreen"] use')
  if (!use) return
  const href = fullscreen ? '#vditor-icon-contract' : '#vditor-icon-fullscreen'
  use.setAttribute('href', href)
  use.setAttribute('xlink:href', href)
}

/**
 * A focused Vditor instance for published articles. It supports both instant
 * rendering (IR) and the raw source Markdown mode (SV) used by the split view,
 * and owns no drafts or recovery panes. The split view's public-template
 * preview is rendered by the article editor next to this editor.
 */
export function MarkdownEditor({
  value,
  csrfToken,
  onChange,
  onNotice,
  mode = 'ir',
  layout = mode === 'sv' ? 'split' : 'single',
  template = 'metro-technical',
  fullscreen = false,
  onToggleFullscreen,
}: {
  value: string
  csrfToken: string
  onChange: (markdown: string) => void
  onNotice?: (message: string) => void
  mode?: 'ir' | 'sv'
  layout?: 'single' | 'split'
  template?: string
  fullscreen?: boolean
  onToggleFullscreen?: () => void
}) {
  const rawId = useId()
  const containerId = `article-vditor-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const editorRef = useRef<Vditor | null>(null)
  const latestRef = useRef(value)
  const eolRef = useRef(detectEol(value))
  const onChangeRef = useRef(onChange)
  const onNoticeRef = useRef(onNotice)
  const csrfTokenRef = useRef(csrfToken)
  const onToggleFullscreenRef = useRef(onToggleFullscreen)
  const fullscreenRef = useRef(fullscreen)
  onChangeRef.current = onChange
  onNoticeRef.current = onNotice
  csrfTokenRef.current = csrfToken
  onToggleFullscreenRef.current = onToggleFullscreen
  fullscreenRef.current = fullscreen
  eolRef.current = detectEol(value)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const isDarkTheme = () => {
      const selected = document.documentElement.dataset.theme
      return selected === 'dark' || ((selected === undefined || selected === '') && media.matches)
    }
    const applyTheme = () => {
      const isDark = isDarkTheme()
      editorRef.current?.setTheme(isDark ? 'dark' : 'classic', isDark ? 'dark' : 'light')
    }
    const isDark = isDarkTheme()
    const theme = isDark ? 'dark' : 'classic'
    // Content themes ship as light.css / dark.css, unlike the editor's "classic".
    const contentTheme = isDark ? 'dark' : 'light'
    latestRef.current = value
    const vditor = new Vditor(containerId, {
      value,
      mode,
      lang: 'zh_CN',
      height: '100%',
      placeholder: '正文 Markdown。拖入图片会自动上传并插入链接。',
      theme,
      icon: 'ant',
      cdn: '/vendor/vditor',
      cache: { enable: false },
      typewriterMode: false,
      toolbarConfig: { pin: true },
      counter: { enable: true, type: 'text' },
      outline: { enable: false, position: 'left' },
      toolbar: [
        'headings', 'bold', 'italic', 'strike', '|',
        'list', 'ordered-list', 'check', 'quote', '|',
        'code', 'inline-code', 'link', 'upload', 'table', '|',
        'undo', 'redo', '|',
        'fullscreen',
      ],
      preview: {
        delay: 200,
        maxWidth: 760,
        mode: 'editor',
        hljs: { enable: true, lineNumber: true, style: 'github-dark' },
        markdown: { sanitize: true, inlineMath: true, gfmAutoLink: false },
        math: { engine: 'KaTeX' },
        transform: safePreviewHtml,
        theme: { current: contentTheme, path: '/vendor/vditor/dist/css/content-theme' },
      },
      link: { isOpen: false },
      image: { isPreview: false },
      upload: {
        max: 12 * 1024 * 1024,
        accept: 'image/jpeg,image/png,image/webp,image/avif,image/gif',
        multiple: true,
        filename: (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_'),
        validate: (files) => {
          if (files.length === 0) return '没有选择图片。'
          for (const file of files) {
            if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) {
              return '只支持 JPEG、PNG、WebP、AVIF 或静态 GIF。'
            }
            if (file.size > 12 * 1024 * 1024) return '图片不能超过 12 MiB。'
          }
          return true
        },
        handler: async (files) => {
          const selected = files.slice(0, 10)
          if (selected.length === 0) return '没有选择图片'
          const failures: string[] = []
          let uploadedCount = 0
          for (const file of selected) {
            try {
              const uploaded = await uploadMedia(file, csrfTokenRef.current)
              const alt = file.name.replace(/[[\]]/g, '')
              // One insert per file keeps the cursor after each image; Vditor
              // calls this handler for drag-and-drop, paste and toolbar picks.
              editorRef.current?.insertMD(`\n![${alt}](${uploaded.url})\n`)
              uploadedCount += 1
            } catch (error) {
              failures.push(`${file.name}: ${error instanceof Error ? error.message : '图片上传失败'}`)
            }
          }
          if (uploadedCount > 0) onNoticeRef.current?.(`已上传 ${uploadedCount} 张图片并转为 WebP`)
          if (failures.length > 0) {
            const message = failures.join('；')
            onNoticeRef.current?.(message)
            return message
          }
          return ''
        },
      },
      input: (markdown) => {
        const internals = editorRef.current as unknown as {
          vditor?: { lute?: LuteLike; ir?: { element?: HTMLPreElement } }
        } | null
        const element = internals?.vditor?.ir?.element
        const lute = internals?.vditor?.lute
        let content = normaliseVditorMarkdown(markdown)
        if (editorRef.current?.getCurrentMode?.() === 'ir' && element && lute) {
          try {
            // Lute drops <br> when it serialises the IR DOM; preserve real hard
            // breaks with the same serializer used by the draft workbench.
            content = serializeVditorIr(element.innerHTML, lute)
          } catch {
            // Fall back to Vditor's public serialisation above.
          }
        }
        const normalised = eolRef.current === '\r\n'
          ? content.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')
          : content
        latestRef.current = normalised
        onChangeRef.current(normalised)
      },
      after: () => {
        editorRef.current = vditor
        applyTheme()
        updateFullscreenIcon(containerId, fullscreenRef.current)
        // Replace Vditor's native fullscreen with the article editor's shell
        // fullscreen so the source and template preview stay visible together.
        const root = document.getElementById(containerId)
        const fullscreenButton = root?.querySelector<HTMLElement>('.vditor-toolbar [data-type="fullscreen"]')
        fullscreenButton?.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopImmediatePropagation()
          onToggleFullscreenRef.current?.()
        }, true)
      },
    })
    const observer = new MutationObserver(applyTheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    media.addEventListener('change', applyTheme)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', applyTheme)
      editorRef.current = null
      vditor.destroy()
    }
    // Recreate only when switching between instant rendering (IR) and source (SV).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerId, mode])

  useEffect(() => {
    updateFullscreenIcon(containerId, fullscreen)
  }, [containerId, fullscreen, mode])

  // Reloading or restoring a revision replaces the value from outside the editor.
  useEffect(() => {
    const editor = editorRef.current
    if (!editor?.vditor || value === latestRef.current) return
    latestRef.current = value
    editor.setValue(value, false)
  }, [value])

  return (
    <div
      className="vditor-workbench article-vditor"
      data-editor-layout={layout}
      data-article-template={template}
    >
      <div id={containerId} />
    </div>
  )
}
