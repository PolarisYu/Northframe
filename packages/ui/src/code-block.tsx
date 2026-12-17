'use client'

import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { codeLanguageMeta } from './code-meta'
import { codeLanguageIcon } from './language-icons'

const COLLAPSED_THRESHOLD_PX = 420
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function codeBlockShouldCollapse(scrollHeight: number) {
  return scrollHeight > COLLAPSED_THRESHOLD_PX
}

function fallbackCopy(source: string) {
  const textarea = document.createElement('textarea')
  textarea.value = source
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  } finally {
    textarea.remove()
  }
  return copied
}

export function CodeBlock({
  children,
  language,
  filename,
  source,
}: {
  children?: ReactNode
  language: string
  filename?: string
  source: string
}) {
  const bodyId = useId()
  const meta = codeLanguageMeta(language)
  const icon = codeLanguageIcon(meta.id)
  const lineCount = useMemo(() => source.split(/\r?\n/).length, [source])
  const [expanded, setExpanded] = useState(false)
  // Interactive chrome is a client enhancement: static HTML and no-JS readers
  // always receive the complete code block and never dead controls.
  const [enhanced, setEnhanced] = useState(false)
  const [canCollapse, setCanCollapse] = useState(false)
  const [animated, setAnimated] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const bodyRef = useRef<HTMLDivElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const copyTimer = useRef<number | null>(null)

  useIsomorphicLayoutEffect(() => {
    const body = bodyRef.current
    if (!body) return
    setEnhanced(true)
    setAnimated(false)
    const measure = () => {
      const natural = Math.max(body.scrollHeight, preRef.current?.scrollHeight ?? 0)
      // Keep a little room for a horizontal scrollbar once overflow becomes
      // auto, so the expanded cap never adds a vertical scrollbar of its own.
      body.style.setProperty('--nf-code-expanded-height', `${natural + 32}px`)
      const collapsible = codeBlockShouldCollapse(natural)
      setCanCollapse(collapsible)
      if (!collapsible) setExpanded(false)
    }
    measure()
    // Enable transitions only after the initial static -> collapsed layout so
    // the first auto-collapse does not animate on page load.
    let frame = window.requestAnimationFrame(() => setAnimated(true))
    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(measure)
      observer.observe(preRef.current ?? body)
    } else {
      window.addEventListener('resize', measure)
    }
    return () => {
      window.cancelAnimationFrame(frame)
      observer?.disconnect()
      if (!observer) window.removeEventListener('resize', measure)
    }
  }, [source])

  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
  }, [])

  const collapsed = canCollapse && !expanded

  async function copy() {
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(source)
        copied = true
      }
    } catch {
      copied = false
    }
    if (!copied) copied = fallbackCopy(source)
    setCopyState(copied ? 'copied' : 'failed')
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => {
      copyTimer.current = null
      setCopyState('idle')
    }, 1600)
  }

  const copyLabel = copyState === 'copied' ? '已复制' : copyState === 'failed' ? '复制失败' : '复制'

  return (
    <figure
      className="nf-code-block"
      data-language={meta.id}
      data-enhanced={enhanced ? 'true' : 'false'}
      data-can-collapse={canCollapse ? 'true' : 'false'}
      data-animated={animated ? 'true' : 'false'}
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      <figcaption className="nf-code-head">
        <span className="nf-code-identity">
          <span
            className="nf-code-logo"
            title={meta.label}
            aria-label={`${meta.label} 语言`}
            role="img"
          >
            <svg
              className="nf-code-logo-svg"
              viewBox={icon.viewBox}
              aria-hidden="true"
              focusable="false"
              dangerouslySetInnerHTML={{ __html: icon.body }}
            />
          </span>
          <span className="nf-code-title" title={filename || meta.label}>
            {filename || meta.label}
          </span>
        </span>
        <button
          type="button"
          className="nf-code-copy"
          onClick={() => void copy()}
          aria-label={`复制${filename ? ` ${filename} ` : ''}代码`}
          data-state={copyState}
        >
          {copyState === 'copied' ? (
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="m3 8.5 3.1 3.1L13 4.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <rect x="5" y="5" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1.3" />
              <path d="M3 11V3h8" fill="none" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          )}
          <span aria-live="polite">{copyLabel}</span>
        </button>
      </figcaption>
      <div
        id={bodyId}
        ref={bodyRef}
        className={`nf-code-body${collapsed ? ' is-collapsed' : ''}`}
      >
        <pre ref={preRef} className="nf-code-pre">{children}</pre>
      </div>
      {canCollapse ? (
        <button
          type="button"
          className="nf-code-toggle"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={bodyId}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            <path
              d="m2.5 4.5 3.5 3.5 3.5-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
          {expanded ? '收起代码' : `展开全部 · ${lineCount} 行`}
        </button>
      ) : null}
    </figure>
  )
}
