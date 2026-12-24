import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { applyCommand, type MarkdownCommand } from '../commands'
import {
  appendBlockText,
  countLines,
  deleteBlockText,
  detectEol,
  normalizeEol,
  parseBlocks,
  restoreEol,
  updateBlockText,
} from '../document'
import { resolveLabels } from '../labels'
import {
  previewScrollToSourceTop,
  sourceScrollToPreviewTop,
  type PreviewAnchor,
} from '../scroll-sync'
import type { EditorAdapter, EditorBlock, EditorMode } from '../types'
import { PreviewPane } from './PreviewPane'
import { SourceEditor, type SourceEditorHandle, type SourceScrollInfo } from './SourceEditor'
import { Toolbar } from './Toolbar'

export interface EditorProps {
  value: string
  onChange: (value: string) => void
  adapter: EditorAdapter
  mode?: EditorMode
  readOnly?: boolean
  syncScroll?: boolean
  placeholder?: string
  onNotice?: (message: string) => void
  className?: string
  minHeight?: number | string
  fullscreen?: boolean
  onToggleFullscreen?: () => void
}

interface ActiveBlockState {
  block: EditorBlock
  baseSource: string
  baseBlocks: EditorBlock[]
  draft: string
  original: string
}

interface HistoryState {
  past: string[]
  future: string[]
}

const HISTORY_LIMIT = 100
const DEFAULT_MAX_IMAGE_BYTES = 12 * 1024 * 1024
const DEFAULT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']

function proposedSourceFor(active: ActiveBlockState, draft: string) {
  if (active.block.id.startsWith('block-new-')) {
    if (draft.trim().length === 0) return active.baseSource
    const trimmed = active.baseSource.replace(/\n+$/, '')
    return trimmed ? `${trimmed}\n\n${draft}` : draft
  }
  if (draft.trim().length === 0) return deleteBlockText(active.baseSource, active.block)
  return updateBlockText(active.baseSource, active.block, draft)
}

function insertMarkdownBlock(value: string, start: number, end: number, markdown: string) {
  const before = value.slice(0, start)
  const after = value.slice(end)
  const prefix = before.length === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const suffix = after.length === 0 || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  const next = before + prefix + markdown + suffix + after
  const caret = before.length + prefix.length + markdown.length
  return { value: next, caret }
}

function buildImageMarkdown(url: string, alt: string, title?: string) {
  const cleanAlt = alt.replace(/[[\]\r\n]/g, ' ').trim() || 'image'
  const cleanTitle = title?.replace(/["\r\n]/g, ' ').trim()
  return cleanTitle ? `![${cleanAlt}](${url} "${cleanTitle}")` : `![${cleanAlt}](${url})`
}

export function Editor({
  value,
  onChange,
  adapter,
  mode = 'instant',
  readOnly = false,
  syncScroll = true,
  placeholder,
  onNotice,
  className = '',
  minHeight,
  fullscreen = false,
  onToggleFullscreen,
}: EditorProps) {
  const canonicalInitial = useMemo(() => normalizeEol(value), [])
  const labels = useMemo(() => resolveLabels(adapter.labels), [adapter.labels])
  const eolRef = useRef<'\n' | '\r\n'>(detectEol(value))
  const sourceRef = useRef(canonicalInitial)
  const [source, setSourceState] = useState(canonicalInitial)
  const committedBlocks = useMemo(() => parseBlocks(source), [source])
  const [active, setActiveState] = useState<ActiveBlockState | null>(null)
  const activeRef = useRef<ActiveBlockState | null>(null)
  const pendingSourceRef = useRef<string | null>(null)
  const emittedRef = useRef<string | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onNoticeRef = useRef(onNotice)
  onNoticeRef.current = onNotice
  const adapterRef = useRef(adapter)
  adapterRef.current = adapter
  const labelsRef = useRef(labels)
  labelsRef.current = labels
  const modeRef = useRef(mode)
  modeRef.current = mode
  const readOnlyRef = useRef(readOnly)
  readOnlyRef.current = readOnly
  const historyRef = useRef<HistoryState>({ past: [], future: [] })
  const lastHistoryAtRef = useRef(0)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [syncScrollState, setSyncScrollState] = useState(syncScroll)
  const [uploading, setUploading] = useState(false)
  const activeInputRef = useRef<HTMLTextAreaElement>(null)
  const activeEditorRef = useRef<HTMLDivElement>(null)
  const sourceEditorRef = useRef<SourceEditorHandle>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const previewWrapRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sourceInfoRef = useRef<SourceScrollInfo | null>(null)
  const anchorsRef = useRef<PreviewAnchor[]>([])
  const anchorsDirtyRef = useRef(true)
  const scrollLockRef = useRef<{ driver: 'source' | 'preview'; at: number } | null>(null)

  function setActive(next: ActiveBlockState | null) {
    activeRef.current = next
    setActiveState(next)
  }

  function emitValue(canonical: string) {
    emittedRef.current = canonical
    onChangeRef.current(restoreEol(canonical, eolRef.current))
  }

  function pushHistory(previous: string) {
    const history = historyRef.current
    history.past.push(previous)
    if (history.past.length > HISTORY_LIMIT) history.past.shift()
    history.future = []
    lastHistoryAtRef.current = Date.now()
    setHistoryVersion((version) => version + 1)
  }

  function commitSource(next: string, previous: string, recordHistory = true) {
    if (next === previous) return
    if (recordHistory) pushHistory(previous)
    sourceRef.current = next
    setSourceState(next)
    emitValue(next)
  }

  // Keep external value changes (revision restore, reload, programmatic setValue)
  // in sync without clobbering an emitted draft from this editor.
  useEffect(() => {
    const canonical = normalizeEol(value)
    if (canonical === sourceRef.current) {
      if (emittedRef.current === null) emittedRef.current = canonical
      return
    }
    if (emittedRef.current !== null && canonical === emittedRef.current) return
    eolRef.current = detectEol(value)
    emittedRef.current = canonical
    pendingSourceRef.current = null
    activeRef.current = null
    setActiveState(null)
    sourceRef.current = canonical
    setSourceState(canonical)
    historyRef.current = { past: [], future: [] }
    lastHistoryAtRef.current = 0
    setHistoryVersion((version) => version + 1)
  }, [value])

  // Leaving instant mode commits any active block edit so source/preview stay current.
  useEffect(() => {
    const current = activeRef.current
    if (mode === 'instant' || !current) return
    const proposed = proposedSourceFor(current, current.draft)
    pendingSourceRef.current = null
    setActive(null)
    if (proposed !== current.baseSource) {
      pushHistory(current.baseSource)
      sourceRef.current = proposed
      setSourceState(proposed)
      emitValue(proposed)
    }
  }, [mode])

  const displaySource = active ? (pendingSourceRef.current ?? source) : source
  const displaySourceRef = useRef(displaySource)
  displaySourceRef.current = displaySource

  const blocks = useMemo(() => {
    if (!active) return committedBlocks
    if (active.block.id.startsWith('block-new-')) return [...active.baseBlocks, active.block]
    return active.baseBlocks.map((block) => (
      block.id === active.block.id ? { ...block, text: active.draft } : block
    ))
  }, [active, committedBlocks])

  // Focus the block editor whenever a block is activated.
  const activeBlockId = active?.block.id ?? null
  useEffect(() => {
    if (!activeBlockId) return
    window.requestAnimationFrame(() => {
      const input = activeInputRef.current
      if (!input) return
      input.focus()
      const end = input.value.length
      input.setSelectionRange(end, end)
      resizeActiveInput(input)
    })
  }, [activeBlockId])

  useLayoutEffect(() => {
    if (active && activeInputRef.current) resizeActiveInput(activeInputRef.current)
  }, [active?.draft])

  function resizeActiveInput(element: HTMLTextAreaElement) {
    element.style.height = 'auto'
    element.style.height = `${Math.max(96, element.scrollHeight)}px`
  }

  function handleSourceChange(next: string) {
    const previous = sourceRef.current
    if (next === previous) return
    sourceRef.current = next
    setSourceState(next)
    emitValue(next)
    if (Date.now() - lastHistoryAtRef.current >= 400) pushHistory(previous)
  }

  function handleSourceWithHistory(next: string) {
    const previous = sourceRef.current
    if (next === previous) return
    pushHistory(previous)
    sourceRef.current = next
    setSourceState(next)
    emitValue(next)
  }

  function undo() {
    if (activeRef.current) return
    const history = historyRef.current
    const previous = history.past.pop()
    if (previous === undefined) return
    history.future.push(sourceRef.current)
    sourceRef.current = previous
    setSourceState(previous)
    emitValue(previous)
    lastHistoryAtRef.current = 0
    setHistoryVersion((version) => version + 1)
  }

  function redo() {
    if (activeRef.current) return
    const history = historyRef.current
    const next = history.future.pop()
    if (next === undefined) return
    history.past.push(sourceRef.current)
    sourceRef.current = next
    setSourceState(next)
    emitValue(next)
    lastHistoryAtRef.current = 0
    setHistoryVersion((version) => version + 1)
  }

  function updateActiveDraft(nextDraft: string) {
    const current = activeRef.current
    if (!current) return
    const nextActive = { ...current, draft: nextDraft }
    setActive(nextActive)
    const proposed = proposedSourceFor(current, nextDraft)
    pendingSourceRef.current = proposed
    emitValue(proposed)
  }

  function commitActive() {
    const current = activeRef.current
    if (!current) return sourceRef.current
    const proposed = proposedSourceFor(current, current.draft)
    pendingSourceRef.current = null
    setActive(null)
    if (proposed !== current.baseSource) {
      pushHistory(current.baseSource)
      sourceRef.current = proposed
      setSourceState(proposed)
      emitValue(proposed)
    }
    return proposed
  }

  function cancelActive() {
    const current = activeRef.current
    if (!current) return
    pendingSourceRef.current = null
    setActive(null)
    emitValue(current.baseSource)
  }

  function startEditingBlock(block: EditorBlock, baseSource: string, baseBlocks: EditorBlock[]) {
    pendingSourceRef.current = baseSource
    setActive({
      block,
      baseSource,
      baseBlocks,
      draft: block.text,
      original: block.text,
    })
  }

  function activateAnchor(anchorElement: HTMLElement) {
    if (readOnlyRef.current || modeRef.current !== 'instant') return
    const container = previewWrapRef.current
    if (!container) return
    const anchorElements = Array.from(container.querySelectorAll<HTMLElement>('[data-editor-anchor]'))
    const clickedIndex = anchorElements.indexOf(anchorElement)
    if (clickedIndex < 0) return
    const clickedId = anchorElement.getAttribute('data-editor-anchor')
    if (activeRef.current && clickedId === activeRef.current.block.id) return
    if (activeRef.current) commitActive()
    const freshSource = sourceRef.current
    const freshBlocks = parseBlocks(freshSource)
    const chosen = freshBlocks[Math.min(clickedIndex, freshBlocks.length - 1)]
    if (!chosen) return
    startEditingBlock(chosen, freshSource, freshBlocks)
  }

  function addBlock() {
    if (readOnlyRef.current) return
    if (activeRef.current) commitActive()
    const baseSource = sourceRef.current
    const baseBlocks = parseBlocks(baseSource)
    const lineStart = countLines(baseSource)
    const synthetic: EditorBlock = {
      id: `block-new-${lineStart}`,
      index: baseBlocks.length,
      kind: 'paragraph',
      start: baseSource.length,
      end: baseSource.length,
      lineStart,
      lineEnd: lineStart,
      text: '',
    }
    startEditingBlock(synthetic, baseSource, baseBlocks)
  }

  function handleInstantClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (modeRef.current !== 'instant' || readOnlyRef.current) return
    const target = event.target as Element | null
    if (!target) return
    if (target.closest('a, button, input, textarea, select, summary, details')) {
      // Avoid accidental navigation while editing; links remain reachable via
      // preview mode or the browser's normal modifier-click behaviour.
      if (target.closest('a') && !event.metaKey && !event.ctrlKey) event.preventDefault()
      return
    }
    if (activeEditorRef.current?.contains(target)) return
    const anchor = target.closest('[data-editor-anchor]')
    if (!anchor || !(anchor instanceof HTMLElement)) return
    activateAnchor(anchor)
  }

  function handleActiveBlur(event: React.FocusEvent<HTMLTextAreaElement>) {
    const related = event.relatedTarget as Element | null
    if (related?.closest('.nfe-toolbar, .nfe-block-editor')) return
    commitActive()
  }

  function handleActiveKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    const current = activeRef.current
    if (!current) return
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelActive()
      return
    }
    if (handleFormattingShortcut(event, 'active')) return
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      commitActive()
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      const element = event.currentTarget
      const start = element.selectionStart
      const end = element.selectionEnd
      const next = `${current.draft.slice(0, start)}  ${current.draft.slice(end)}`
      updateActiveDraft(next)
      window.requestAnimationFrame(() => {
        element.setSelectionRange(start + 2, start + 2)
        resizeActiveInput(element)
      })
    }
  }

  function handleSourceKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    handleFormattingShortcut(event, 'source')
  }

  function activeSelection() {
    const input = activeInputRef.current
    const current = activeRef.current
    return {
      start: input?.selectionStart ?? current?.draft.length ?? 0,
      end: input?.selectionEnd ?? current?.draft.length ?? 0,
    }
  }

  function sourceSelection() {
    return sourceEditorRef.current?.getSelection() ?? { start: 0, end: 0 }
  }

  function runCommand(command: MarkdownCommand) {
    if (readOnlyRef.current) return
    if (modeRef.current === 'preview') return
    if (activeRef.current) {
      const current = activeRef.current
      const selection = activeSelection()
      const result = applyCommand(current.draft, selection.start, selection.end, command)
      updateActiveDraft(result.value)
      window.requestAnimationFrame(() => {
        const input = activeInputRef.current
        if (!input) return
        input.focus()
        input.setSelectionRange(result.selectionStart, result.selectionEnd)
        resizeActiveInput(input)
      })
      return
    }
    if (modeRef.current === 'source' || modeRef.current === 'split') {
      const selection = sourceSelection()
      const result = applyCommand(sourceRef.current, selection.start, selection.end, command)
      handleSourceWithHistory(result.value)
      sourceEditorRef.current?.setSelection(result.selectionStart, result.selectionEnd)
    }
  }

  function handleFormattingShortcut(
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
    target: 'active' | 'source',
  ): boolean {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return false
    const key = event.key.toLowerCase()
    const map: Record<string, MarkdownCommand> = {
      b: 'bold',
      i: 'italic',
      k: 'link',
      e: 'inlineCode',
    }
    const command = map[key]
    if (!command) return false
    event.preventDefault()
    if (target === 'active' && activeRef.current) {
      const selection = activeSelection()
      const result = applyCommand(activeRef.current.draft, selection.start, selection.end, command)
      updateActiveDraft(result.value)
      window.requestAnimationFrame(() => {
        const input = activeInputRef.current
        if (!input) return
        input.setSelectionRange(result.selectionStart, result.selectionEnd)
        resizeActiveInput(input)
      })
    } else if (target === 'source' && (modeRef.current === 'source' || modeRef.current === 'split')) {
      const selection = sourceSelection()
      const result = applyCommand(sourceRef.current, selection.start, selection.end, command)
      handleSourceWithHistory(result.value)
      sourceEditorRef.current?.setSelection(result.selectionStart, result.selectionEnd)
    }
    return true
  }

  function insertMarkdownFromUpload(markdown: string) {
    const current = activeRef.current
    if (current) {
      const input = activeInputRef.current
      const start = input?.selectionStart ?? current.draft.length
      const end = input?.selectionEnd ?? current.draft.length
      const inserted = insertMarkdownBlock(current.draft, start, end, markdown)
      updateActiveDraft(inserted.value)
      window.requestAnimationFrame(() => {
        const element = activeInputRef.current
        if (!element) return
        element.focus()
        element.setSelectionRange(inserted.caret, inserted.caret)
        resizeActiveInput(element)
      })
      return
    }
    if (modeRef.current === 'source' || modeRef.current === 'split') {
      const selection = sourceSelection()
      const inserted = insertMarkdownBlock(sourceRef.current, selection.start, selection.end, markdown)
      handleSourceWithHistory(inserted.value)
      sourceEditorRef.current?.setSelection(inserted.caret, inserted.caret)
      return
    }
    if (modeRef.current === 'instant') {
      const next = appendBlockText(sourceRef.current, markdown)
      handleSourceWithHistory(next)
    }
  }

  async function uploadFiles(filesInput: File[]) {
    const currentAdapter = adapterRef.current
    const currentLabels = labelsRef.current
    const images = filesInput.filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) return
    if (!currentAdapter.uploadImage) {
      onNoticeRef.current?.(currentLabels.uploadFailed)
      return
    }
    const maxBytes = currentAdapter.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES
    const accepted = new Set(currentAdapter.acceptedImageTypes ?? DEFAULT_IMAGE_TYPES)
    const uploadOne = currentAdapter.uploadImage
    setUploading(true)
    let uploaded = 0
    try {
      for (const file of images) {
        if (file.size > maxBytes) {
          onNoticeRef.current?.(`${currentLabels.imageTooLarge}: ${file.name}`)
          continue
        }
        if (file.type && !accepted.has(file.type)) {
          onNoticeRef.current?.(`${currentLabels.imageType}: ${file.name}`)
          continue
        }
        try {
          const result = await uploadOne(file)
          const alt = result.alt ?? file.name.replace(/[[\]]/g, ' ').trim()
          const markdown = buildImageMarkdown(result.url, alt, result.title)
          insertMarkdownFromUpload(markdown)
          uploaded += 1
        } catch (error) {
          const detail = error instanceof Error ? error.message : ''
          onNoticeRef.current?.(`${currentLabels.uploadFailed}${detail ? `: ${detail}` : ''}`)
        }
      }
      if (uploaded > 0) onNoticeRef.current?.(currentLabels.uploaded(uploaded))
    } finally {
      setUploading(false)
    }
  }

  function handleRootDrop(event: ReactDragEvent<HTMLDivElement>) {
    if (event.defaultPrevented) return
    const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'))
    if (files.length === 0) return
    event.preventDefault()
    void uploadFiles(files)
  }

  // Re-measure preview anchors after content or adapter changes.
  useEffect(() => {
    anchorsDirtyRef.current = true
    const preview = previewRef.current
    if (!preview || mode !== 'split') return
    const observer = new ResizeObserver(() => { anchorsDirtyRef.current = true })
    observer.observe(preview)
    return () => observer.disconnect()
  }, [adapter, blocks, mode, source])

  function loadPreviewAnchors() {
    const preview = previewRef.current
    if (!preview) return []
    const previewRect = preview.getBoundingClientRect()
    const elements = Array.from(preview.querySelectorAll<HTMLElement>('[data-editor-anchor]'))
    const measured: PreviewAnchor[] = []
    for (const element of elements) {
      const startLine = Number(element.dataset.editorAnchorStart)
      const endLine = Number(element.dataset.editorAnchorEnd)
      const rect = element.getBoundingClientRect()
      if (!Number.isFinite(startLine) || !Number.isFinite(endLine) || rect.height <= 0) continue
      measured.push({
        id: element.dataset.editorAnchor ?? '',
        startLine,
        endLine,
        top: rect.top - previewRect.top + preview.scrollTop,
        height: rect.height,
      })
    }
    anchorsRef.current = measured
    anchorsDirtyRef.current = false
    return measured
  }

  function currentAnchors() {
    if (anchorsDirtyRef.current || anchorsRef.current.length === 0) return loadPreviewAnchors()
    return anchorsRef.current
  }

  function handleSourceScroll(info: SourceScrollInfo) {
    sourceInfoRef.current = info
    if (modeRef.current !== 'split' || !syncScrollState) return
    const now = performance.now()
    const lock = scrollLockRef.current
    if (lock && lock.driver === 'preview' && now - lock.at < 140) return
    const preview = previewRef.current
    if (!preview) return
    const anchors = currentAnchors()
    const sourceMetrics = { lineHeight: info.lineHeight, lineCount: countLines(displaySourceRef.current) }
    const previewMax = preview.scrollHeight - preview.clientHeight
    const target = sourceScrollToPreviewTop(info.scrollTop, sourceMetrics, anchors, previewMax)
    if (Math.abs(preview.scrollTop - target) > 1) {
      scrollLockRef.current = { driver: 'source', at: now }
      preview.scrollTop = target
    }
  }

  const handlePreviewScroll = useCallback(() => {
    if (modeRef.current !== 'split' || !syncScrollState) return
    const now = performance.now()
    const lock = scrollLockRef.current
    if (lock && lock.driver === 'source' && now - lock.at < 140) return
    const preview = previewRef.current
    const sourceHandle = sourceEditorRef.current
    if (!preview || !sourceHandle) return
    const metrics = sourceHandle.getMetrics()
    const sourceMetrics = { lineHeight: metrics.lineHeight, lineCount: countLines(displaySourceRef.current) }
    const anchors = currentAnchors()
    const previewMax = Math.max(0, preview.scrollHeight - preview.clientHeight)
    const sourceMax = Math.max(0, metrics.scrollHeight - metrics.clientHeight)
    const target = previewScrollToSourceTop(preview.scrollTop, sourceMetrics, anchors, previewMax, sourceMax)
    const currentTop = preview.scrollTop
    if (Math.abs(metrics.scrollTop - target) > 1) {
      scrollLockRef.current = { driver: 'preview', at: now }
      sourceHandle.scrollTo(target)
    }
    if (currentTop < 0) scrollLockRef.current = null
  }, [syncScrollState])

  // Re-measure when CSS layout changes without a content change.
  useEffect(() => {
    if (mode !== 'split') return
    const preview = previewRef.current
    const source = previewWrapRef.current
    if (!preview || !source) return
    const onResize = () => { anchorsDirtyRef.current = true }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [mode])

  const historyState = useMemo(() => ({
    canUndo: !active && historyRef.current.past.length > 0,
    canRedo: !active && historyRef.current.future.length > 0,
  }), [historyVersion, active])

  const renderBlockWithText = (block: EditorBlock, text: string) => {
    const draftBlock = { ...block, text }
    if (adapter.renderBlock) return adapter.renderBlock(draftBlock)
    if (adapter.renderMarkdown) return adapter.renderMarkdown(text)
    return <pre className="nfe-preview-fallback">{text}</pre>
  }

  const renderActive = (block: EditorBlock) => {
    if (!active) return null
    return (
      <div className="nfe-block-editor" ref={activeEditorRef}>
        <div className="nfe-block-editor-head">
          <span className="nfe-block-editor-label">{labels.editBlock}</span>
          <div className="nfe-block-editor-actions">
            <button
              type="button"
              className="nfe-block-done"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commitActive()}
            >
              {labels.done}
            </button>
            <button
              type="button"
              className="nfe-block-cancel"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => cancelActive()}
            >
              {labels.cancel}
            </button>
          </div>
        </div>
        <textarea
          ref={activeInputRef}
          className="nfe-block-input"
          value={active.draft}
          onChange={(event) => {
            updateActiveDraft(event.target.value)
            resizeActiveInput(event.target)
          }}
          onBlur={handleActiveBlur}
          onKeyDown={handleActiveKeyDown}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'))
            if (files.length > 0) {
              event.preventDefault()
              void uploadFiles(files)
            }
          }}
          onDrop={(event) => {
            const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'))
            if (files.length > 0) {
              event.preventDefault()
              void uploadFiles(files)
            }
          }}
          aria-label={labels.editBlock}
          placeholder={labels.blockPlaceholder}
          spellCheck={false}
          wrap="soft"
        />
        <div className="nfe-block-live">
          <span className="nfe-block-live-label">{labels.livePreview}</span>
          <div className="nfe-block-live-content">{renderBlockWithText(block, active.draft)}</div>
        </div>
      </div>
    )
  }

  const syncEnabled = syncScrollState
  const rootStyle = {
    ...(adapter.style ?? {}),
    ...(minHeight !== undefined ? { minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight } : {}),
  }
  const effectivePlaceholder = placeholder ?? labels.sourcePlaceholder
  const toolbarEditable = !readOnly && !(mode === 'instant' && !active)
  const splitBlocks = active && mode !== 'instant' ? parseBlocks(displaySource) : committedBlocks

  return (
    <div
      className={`nfe nfe-mode-${mode} ${adapter.className ?? ''} ${className}`.trim()}
      style={rootStyle}
      data-editor-adapter={adapter.id}
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) event.preventDefault()
      }}
      onDrop={handleRootDrop}
    >
      {mode !== 'preview' ? (
        <Toolbar
          labels={labels}
          mode={mode}
          readOnly={!toolbarEditable}
          canUndo={historyState.canUndo}
          canRedo={historyState.canRedo}
          uploading={uploading}
          syncScroll={syncEnabled}
          onCommand={runCommand}
          onUndo={undo}
          onRedo={redo}
          onPickImage={() => fileInputRef.current?.click()}
          onToggleSyncScroll={() => setSyncScrollState((value) => !value)}
          fullscreen={fullscreen}
          onToggleFullscreen={onToggleFullscreen ?? null}
        />
      ) : null}
      <input
        ref={fileInputRef}
        className="nfe-file-input"
        type="file"
        accept={(adapter.acceptedImageTypes ?? DEFAULT_IMAGE_TYPES).join(',')}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          void uploadFiles(files)
        }}
      />
      <div className="nfe-body">
        {mode === 'source' ? (
          <SourceEditor
            ref={sourceEditorRef}
            value={displaySource}
            onChange={handleSourceChange}
            onKeyDown={handleSourceKeyDown}
            onPasteFiles={(files) => { void uploadFiles(files) }}
            onDropFiles={(files) => { void uploadFiles(files) }}
            readOnly={readOnly}
            placeholder={effectivePlaceholder}
            labels={labels}
          />
        ) : null}
        {mode === 'split' ? (
          <div className="nfe-split">
            <SourceEditor
              ref={sourceEditorRef}
              value={displaySource}
              onChange={handleSourceChange}
              onScrollInfo={handleSourceScroll}
              onKeyDown={handleSourceKeyDown}
              onPasteFiles={(files) => { void uploadFiles(files) }}
              onDropFiles={(files) => { void uploadFiles(files) }}
              readOnly={readOnly}
              placeholder={effectivePlaceholder}
              labels={labels}
              className="nfe-split-source"
            />
            <PreviewPane
              ref={previewRef}
              adapter={adapter}
              source={displaySource}
              blocks={splitBlocks}
              onScroll={handlePreviewScroll}
              onLoadCapture={() => { anchorsDirtyRef.current = true }}
              className="nfe-split-preview"
            />
          </div>
        ) : null}
        {mode === 'instant' || mode === 'preview' ? (
          <div
            className="nfe-instant"
            ref={previewWrapRef}
            onClick={mode === 'instant' ? handleInstantClick : undefined}
          >
            <PreviewPane
              ref={previewRef}
              adapter={adapter}
              source={displaySource}
              blocks={blocks}
              activeBlockId={mode === 'instant' ? activeBlockId : null}
              renderActive={mode === 'instant' ? renderActive : null}
              onLoadCapture={() => { anchorsDirtyRef.current = true }}
              className="nfe-instant-preview"
            />
            {mode === 'instant' && !readOnly ? (
              <div className="nfe-instant-footer">
                <button type="button" className="nfe-add-block" onClick={addBlock}>
                  ＋ {labels.addBlock}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
