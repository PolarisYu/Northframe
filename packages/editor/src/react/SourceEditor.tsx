import { forwardRef, useImperativeHandle, useMemo, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import type { EditorLabels } from '../types'

export interface SourceScrollInfo {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
  lineHeight: number
}

export interface SourceEditorHandle {
  focus: () => void
  getSelection: () => { start: number; end: number }
  setSelection: (start: number, end: number) => void
  scrollTo: (top: number) => void
  getMetrics: () => { scrollTop: number; clientHeight: number; scrollHeight: number; lineHeight: number }
}

interface SourceEditorProps {
  value: string
  onChange: (next: string) => void
  onScrollInfo?: (info: SourceScrollInfo) => void
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onPasteFiles?: (files: File[]) => void
  onDropFiles?: (files: File[]) => void
  readOnly?: boolean
  placeholder: string
  labels: EditorLabels
  className?: string
}

function lineHeightOf(element: HTMLTextAreaElement) {
  const parsed = Number.parseFloat(getComputedStyle(element).lineHeight)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 22
}

export const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(function SourceEditor({
  value,
  onChange,
  onScrollInfo,
  onKeyDown,
  onPasteFiles,
  onDropFiles,
  readOnly = false,
  placeholder,
  labels,
  className = '',
}, ref) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const lines = useMemo(() => value.split('\n').length, [value])

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
    getSelection: () => {
      const element = textareaRef.current
      return { start: element?.selectionStart ?? 0, end: element?.selectionEnd ?? 0 }
    },
    setSelection: (start, end) => {
      const element = textareaRef.current
      if (!element) return
      window.requestAnimationFrame(() => {
        element.focus()
        element.setSelectionRange(start, end)
      })
    },
    scrollTo: (top) => {
      const element = textareaRef.current
      if (element) element.scrollTop = top
    },
    getMetrics: () => {
      const element = textareaRef.current
      if (!element) return { scrollTop: 0, clientHeight: 0, scrollHeight: 0, lineHeight: 22 }
      return {
        scrollTop: element.scrollTop,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        lineHeight: lineHeightOf(element),
      }
    },
  }), [])

  function reportScroll() {
    const element = textareaRef.current
    if (!element) return
    const lineHeight = lineHeightOf(element)
    if (gutterRef.current) gutterRef.current.scrollTop = element.scrollTop
    onScrollInfo?.({
      scrollTop: element.scrollTop,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      lineHeight,
    })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented || readOnly) return
    if (event.key === 'Tab') {
      event.preventDefault()
      const element = event.currentTarget
      const start = element.selectionStart
      const end = element.selectionEnd
      const next = `${value.slice(0, start)}  ${value.slice(end)}`
      onChange(next)
      window.requestAnimationFrame(() => element.setSelectionRange(start + 2, start + 2))
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'))
    if (files.length > 0 && onPasteFiles) {
      event.preventDefault()
      onPasteFiles(files)
    }
  }

  function handleDrop(event: DragEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'))
    if (files.length > 0 && onDropFiles) {
      event.preventDefault()
      onDropFiles(files)
    }
  }

  return (
    <div className={`nfe-source ${className}`.trim()}>
      <div className="nfe-source-gutter" ref={gutterRef} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <span key={index}>{index + 1}</span>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        className="nfe-source-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onScroll={reportScroll}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onDrop={handleDrop}
        aria-label={labels.source}
        placeholder={placeholder}
        readOnly={readOnly}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
    </div>
  )
})
