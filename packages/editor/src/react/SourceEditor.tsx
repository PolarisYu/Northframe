import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import type { EditorLabels } from '../types'
import { imageFilesFromTransfer } from '../clipboard'
import { highlightMarkdown } from '../highlight'

export interface SourceScrollInfo {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
  lineHeight: number
}

export interface SourceLineMetric {
  top: number
  height: number
}

export interface SourceLineLayout {
  lines: SourceLineMetric[]
  lineHeight: number
  clientHeight: number
  scrollHeight: number
}

export interface SourceEditorHandle {
  focus: () => void
  getSelection: () => { start: number; end: number }
  setSelection: (start: number, end: number) => void
  scrollTo: (top: number) => void
  getMetrics: () => { scrollTop: number; clientHeight: number; scrollHeight: number; lineHeight: number }
  getLineLayout: () => SourceLineLayout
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
  const mirrorRef = useRef<HTMLDivElement>(null)
  const highlightLayerRef = useRef<HTMLDivElement>(null)
  const highlightContentRef = useRef<HTMLPreElement>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const lineLayoutRef = useRef<SourceLineLayout | null>(null)
  const layoutKeyRef = useRef('')
  const lines = useMemo(() => value.split('\n').length, [value])
  const highlightTokens = useMemo(() => highlightMarkdown(value), [value])

  function syncHighlightViewport(element: HTMLTextAreaElement) {
    const layer = highlightLayerRef.current
    if (layer) layer.style.width = `${element.clientWidth}px`
    const content = highlightContentRef.current
    if (content) content.style.transform = `translateY(${-element.scrollTop}px)`
  }

  function measureLines(force = false): SourceLineLayout {
    const element = textareaRef.current
    const mirror = mirrorRef.current
    const fallback = lineHeightOf(element ?? document.createElement('textarea'))
    if (!element || !mirror) {
      return lineLayoutRef.current ?? { lines: [{ top: 0, height: fallback }], lineHeight: fallback, clientHeight: 0, scrollHeight: 0 }
    }
    const width = element.clientWidth
    const key = `${width}\u0000${valueRef.current}`
    if (!force && layoutKeyRef.current === key && lineLayoutRef.current) {
      const cached = lineLayoutRef.current
      return {
        ...cached,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      }
    }
    mirror.style.width = `${Math.max(1, width)}px`
    const sourceLines = valueRef.current.split('\n')
    const fragment = document.createDocumentFragment()
    for (let index = 0; index < sourceLines.length; index += 1) {
      const span = document.createElement('span')
      span.textContent = sourceLines[index]!.length > 0 ? sourceLines[index]! : '\u200b'
      fragment.append(span)
      if (index < sourceLines.length - 1) fragment.append(document.createTextNode('\n'))
    }
    mirror.replaceChildren(fragment)
    const mirrorTop = mirror.getBoundingClientRect().top
    const spans = Array.from(mirror.children).filter((child): child is HTMLSpanElement => child instanceof HTMLSpanElement)
    const metrics: SourceLineMetric[] = spans.map((span) => {
      const rect = span.getBoundingClientRect()
      return {
        top: rect.top - mirrorTop,
        height: Math.max(fallback, rect.height),
      }
    })
    const layout: SourceLineLayout = {
      lines: metrics,
      lineHeight: fallback,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }
    lineLayoutRef.current = layout
    layoutKeyRef.current = key
    return layout
  }

  function syncGutterHeights() {
    const layout = measureLines()
    const textarea = textareaRef.current
    if (textarea) syncHighlightViewport(textarea)
    const gutter = gutterRef.current
    if (!gutter) return
    const children = Array.from(gutter.children) as HTMLElement[]
    if (children.length !== layout.lines.length) return
    layout.lines.forEach((line, index) => {
      const target = `${Math.max(layout.lineHeight, line.height)}px`
      if (children[index]!.style.height !== target) children[index]!.style.height = target
    })
  }

  useEffect(() => {
    if (lineLayoutRef.current) layoutKeyRef.current = ''
    let frame = window.requestAnimationFrame(syncGutterHeights)
    const observer = typeof ResizeObserver !== 'undefined' && textareaRef.current
      ? new ResizeObserver(() => {
          if (frame) window.cancelAnimationFrame(frame)
          frame = window.requestAnimationFrame(syncGutterHeights)
        })
      : null
    if (observer && textareaRef.current) observer.observe(textareaRef.current)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [value])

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
      if (element) element.scrollTop = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight))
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
    getLineLayout: () => measureLines(),
  }), [])

  function reportScroll() {
    const element = textareaRef.current
    if (!element) return
    const lineHeight = lineHeightOf(element)
    if (gutterRef.current) gutterRef.current.scrollTop = element.scrollTop
    syncHighlightViewport(element)
    onScrollInfo?.({
      scrollTop: element.scrollTop,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      lineHeight,
    })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented || readOnly || event.nativeEvent.isComposing) return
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
    const files = imageFilesFromTransfer(event.clipboardData)
    if (files.length > 0 && onPasteFiles) {
      event.preventDefault()
      onPasteFiles(files)
    }
  }

  function handleDrop(event: DragEvent<HTMLTextAreaElement>) {
    const files = imageFilesFromTransfer(event.dataTransfer)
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
      <div className="nfe-source-mirror" ref={mirrorRef} aria-hidden="true" />
      <div className="nfe-source-highlight" ref={highlightLayerRef} aria-hidden="true">
        <pre className="nfe-source-highlight-content" ref={highlightContentRef}>
          {highlightTokens.map((token, index) => (
            <span key={index} className={token.kind ? `nfe-tok-${token.kind}` : undefined}>{token.text}</span>
          ))}
          <span className="nfe-source-highlight-tail">{'\u200b'}</span>
        </pre>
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
        wrap="soft"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
    </div>
  )
})
