import { useEffect, useId, useRef } from 'react'
import Vditor from 'vditor'
import 'vditor/dist/index.css'
import './editor/vditor-workbench.css'
import { uploadMedia } from './auth'
import { normaliseVditorMarkdown } from './editor/vditor-serialization'

/**
 * A focused Vditor instance for published articles. Unlike the draft workbench it
 * owns no drafts, recovery or preview panes: the body is Markdown in, Markdown out.
 */
export function MarkdownEditor({
  value,
  csrfToken,
  onChange,
  onNotice,
}: {
  value: string
  csrfToken: string
  onChange: (markdown: string) => void
  onNotice?: (message: string) => void
}) {
  const rawId = useId()
  const containerId = `article-vditor-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const editorRef = useRef<Vditor | null>(null)
  const latestRef = useRef(value)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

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
    const vditor = new Vditor(containerId, {
      value,
      mode: 'ir',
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
              const uploaded = await uploadMedia(file, csrfToken)
              const alt = file.name.replace(/[[\]]/g, '')
              // One insert per file keeps the cursor after each image; Vditor
              // calls this handler for drag-and-drop, paste and toolbar picks.
              editorRef.current?.insertMD(`\n![${alt}](${uploaded.url})\n`)
              uploadedCount += 1
            } catch (error) {
              failures.push(`${file.name}: ${error instanceof Error ? error.message : '图片上传失败'}`)
            }
          }
          if (uploadedCount > 0) onNotice?.(`已上传 ${uploadedCount} 张图片并转为 WebP`)
          if (failures.length > 0) {
            const message = failures.join('；')
            onNotice?.(message)
            return message
          }
          return ''
        },
      },
      input: (markdown) => {
        const normalised = normaliseVditorMarkdown(markdown)
        latestRef.current = normalised
        onChangeRef.current(normalised)
      },
      after: () => {
        editorRef.current = vditor
        applyTheme()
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
    // The editor is created once per article; external value changes are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerId])

  // Reloading or restoring a revision replaces the value from outside the editor.
  useEffect(() => {
    const editor = editorRef.current
    if (!editor?.vditor || value === latestRef.current) return
    latestRef.current = value
    editor.setValue(value, false)
  }, [value])

  return (
    <div className="vditor-workbench article-vditor">
      <div id={containerId} />
    </div>
  )
}
