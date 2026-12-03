import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { CodeMirrorEditor, type CodeMirrorEditorHandle } from './codemirror-editor'
import type { EditorAction } from './editor-commands'
import { EditorToolbar } from './editor-toolbar'
import { loadRecovery, saveRecovery } from './recovery'
import { SafePreview } from './safe-preview'
import { STARTER_MARKDOWN, generateSyntheticLongDocument } from './synthetic-document'
import './editor-lab.css'

const LOCAL_SAVE_DELAY_MS = 650
const PREVIEW_DELAY_MS = 240
const NARROW_VIEWPORT = '(max-width: 760px)'

type Pane = 'source' | 'preview'
type LocalSaveKind = 'loading' | 'pending' | 'saving' | 'saved' | 'error'

interface LocalSaveState {
  kind: LocalSaveKind
  savedAt: number | null
}

function useDebouncedValue<T>(value: T, delay: number, paused: boolean): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [delay, paused, value])

  return debounced
}

function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(NARROW_VIEWPORT)
    const update = () => setNarrow(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  return narrow
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(timestamp)
}

function localSaveLabel(state: LocalSaveState): string {
  if (state.kind === 'loading') return 'Local recovery · Loading…'
  if (state.kind === 'pending') return 'Local recovery · Waiting to save…'
  if (state.kind === 'saving') return 'Local recovery · Saving…'
  if (state.kind === 'error') return 'Local recovery · Save failed; storage unavailable'
  return `Local recovery · Saved${state.savedAt ? ` at ${formatTime(state.savedAt)}` : ''}`
}

export function EditorLab() {
  const editorRef = useRef<CodeMirrorEditorHandle>(null)
  const sourceTabRef = useRef<HTMLButtonElement>(null)
  const previewTabRef = useRef<HTMLButtonElement>(null)
  const saveGenerationRef = useRef(0)
  const latestMarkdownRef = useRef('')
  const recoveryDirtyRef = useRef(false)

  const [initialDocument, setInitialDocument] = useState<string | null>(null)
  const [markdown, setMarkdown] = useState('')
  const [localSave, setLocalSave] = useState<LocalSaveState>({ kind: 'loading', savedAt: null })
  const [recoveryMessage, setRecoveryMessage] = useState('Checking this browser for a lab recovery draft…')
  const [activePane, setActivePane] = useState<Pane>('source')
  const [composing, setComposing] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const narrow = useNarrowViewport()
  const previewMarkdown = useDebouncedValue(markdown, PREVIEW_DELAY_MS, composing)
  const previewCurrent = !composing && previewMarkdown === markdown

  useEffect(() => {
    let active = true

    void loadRecovery().then((record) => {
      if (!active) return
      const content = record?.content ?? STARTER_MARKDOWN
      latestMarkdownRef.current = content
      recoveryDirtyRef.current = true
      setMarkdown(content)
      setInitialDocument(content)
      setLocalSave({
        kind: record ? 'saved' : 'pending',
        savedAt: record?.updatedAt ?? null,
      })
      setRecoveryMessage(
        record
          ? `Restored the browser-only recovery draft from ${formatTime(record.updatedAt)}.`
          : 'Started a synthetic lab draft. No real article was loaded.',
      )
    }).catch(() => {
      if (!active) return
      latestMarkdownRef.current = STARTER_MARKDOWN
      recoveryDirtyRef.current = true
      setMarkdown(STARTER_MARKDOWN)
      setInitialDocument(STARTER_MARKDOWN)
      setLocalSave({ kind: 'error', savedAt: null })
      setRecoveryMessage('IndexedDB recovery is unavailable. Editing remains local to this page; no server fallback exists.')
    })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (initialDocument === null) return

    let cancelled = false
    const generation = ++saveGenerationRef.current
    setLocalSave((current) => ({ kind: 'pending', savedAt: current.savedAt }))

    const timer = window.setTimeout(() => {
      if (cancelled || generation !== saveGenerationRef.current) return
      const updatedAt = Date.now()
      setLocalSave((current) => ({ kind: 'saving', savedAt: current.savedAt }))

      void saveRecovery(markdown, updatedAt).then(() => {
        if (cancelled || generation !== saveGenerationRef.current) return
        recoveryDirtyRef.current = false
        setLocalSave({ kind: 'saved', savedAt: updatedAt })
      }).catch(() => {
        if (cancelled || generation !== saveGenerationRef.current) return
        setLocalSave((current) => ({ kind: 'error', savedAt: current.savedAt }))
      })
    }, LOCAL_SAVE_DELAY_MS)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [initialDocument, markdown])

  useEffect(() => {
    if (initialDocument === null) return

    const flushRecovery = () => {
      if (!recoveryDirtyRef.current) return
      const content = latestMarkdownRef.current
      recoveryDirtyRef.current = false
      void saveRecovery(content).catch(() => {
        if (latestMarkdownRef.current === content) recoveryDirtyRef.current = true
      })
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushRecovery()
    }

    window.addEventListener('pagehide', flushRecovery)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      flushRecovery()
      window.removeEventListener('pagehide', flushRecovery)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [initialDocument])

  useEffect(() => {
    editorRef.current?.requestMeasure()
  }, [activePane, narrow])

  const handleChange = useCallback((value: string) => {
    latestMarkdownRef.current = value
    recoveryDirtyRef.current = true
    setMarkdown(value)
  }, [])

  const handleCompositionChange = useCallback((value: boolean) => {
    setComposing(value)
  }, [])

  const handleAction = (action: EditorAction) => {
    const handled = editorRef.current?.runAction(action)
    if (!handled && action !== 'undo') setAnnouncement('Finish the current IME composition before using formatting tools.')
  }

  const handleGenerate = () => {
    const content = generateSyntheticLongDocument()
    if (!editorRef.current?.replaceDocument(content)) {
      setAnnouncement('Finish the current IME composition before replacing the document.')
      return
    }
    setActivePane('source')
    setAnnouncement('Synthetic long document loaded. No real content was used; undo remains available.')
  }

  const selectPaneWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next: Pane = event.key === 'Home'
      ? 'source'
      : event.key === 'End'
        ? 'preview'
        : activePane === 'source' ? 'preview' : 'source'
    setActivePane(next)
    const nextTab = next === 'source' ? sourceTabRef : previewTabRef
    nextTab.current?.focus()
  }

  return (
    <section className="editor-lab" data-mobile-pane={activePane} aria-label="Isolated editor lab">
      <a className="skip-link" href="#markdown-source" onClick={() => setActivePane('source')}>Skip to Markdown source</a>
      <section className="editor-lab-intro" aria-labelledby="editor-lab-title">
        <div className="editor-lab-title-row">
          <div>
            <p className="eyebrow">ALPHA / ISOLATED PROTOTYPE · NO SERVER WRITES</p>
            <h1 id="editor-lab-title">Markdown source, kept stable.</h1>
          </div>
          <button className="button-primary generate-button" type="button" onClick={handleGenerate} disabled={initialDocument === null}>
            Generate synthetic long document
          </button>
        </div>
        <p>
          A CodeMirror 6 editing surface with browser-only recovery. This is not connected to articles,
          publishing, or the production renderer. Access is protected by the surrounding admin session.
        </p>
      </section>

      <section className="save-state-grid" aria-label="Draft save states">
        <div className="save-state" data-state={localSave.kind} role="status" aria-live="polite" aria-atomic="true">
          <span>BROWSER / INDEXEDDB</span>
          <strong>{localSaveLabel(localSave)}</strong>
          <small>{recoveryMessage}</small>
        </div>
        <div className="save-state" data-state="offline">
          <span>SIMULATED SERVER / DISABLED</span>
          <strong>Server draft · Not saved</strong>
          <small>Writes are intentionally disabled. This lab makes no save or publish network requests.</small>
        </div>
      </section>

      <div className="editor-view-tabs" role={narrow ? 'tablist' : undefined} aria-label="Editor pane" onKeyDown={selectPaneWithKeyboard}>
        <button
          id="source-tab"
          ref={sourceTabRef}
          type="button"
          role={narrow ? 'tab' : undefined}
          aria-selected={narrow ? activePane === 'source' : undefined}
          aria-controls={narrow ? 'markdown-source' : undefined}
          tabIndex={narrow && activePane !== 'source' ? -1 : 0}
          onClick={() => setActivePane('source')}
        >
          Source
        </button>
        <button
          id="preview-tab"
          ref={previewTabRef}
          type="button"
          role={narrow ? 'tab' : undefined}
          aria-selected={narrow ? activePane === 'preview' : undefined}
          aria-controls={narrow ? 'markdown-preview' : undefined}
          tabIndex={narrow && activePane !== 'preview' ? -1 : 0}
          onClick={() => setActivePane('preview')}
        >
          Preview
        </button>
      </div>

      {initialDocument !== null ? (
        <section className="editor-workspace" aria-label="Markdown editing workspace">
          <section
            id="markdown-source"
            className="source-panel"
            data-panel="source"
            tabIndex={-1}
            role={narrow ? 'tabpanel' : 'region'}
            aria-labelledby={narrow ? 'source-tab' : undefined}
            aria-label={narrow ? undefined : 'Markdown source'}
            aria-hidden={narrow ? activePane !== 'source' : undefined}
          >
            <div className="pane-heading">
              <span>01 / SOURCE</span>
              <span>{markdown.length.toLocaleString()} characters</span>
            </div>
            <CodeMirrorEditor
              ref={editorRef}
              initialValue={initialDocument}
              onChange={handleChange}
              onCompositionChange={handleCompositionChange}
            />
            <EditorToolbar onAction={handleAction} />
          </section>

          <section
            id="markdown-preview"
            className="preview-panel"
            data-panel="preview"
            role={narrow ? 'tabpanel' : 'region'}
            aria-labelledby={narrow ? 'preview-tab' : undefined}
            aria-label={narrow ? undefined : 'Safe Markdown preview'}
            aria-hidden={narrow ? activePane !== 'preview' : undefined}
          >
            <div className="pane-heading">
              <span>02 / SAFE SUBSET PREVIEW</span>
              <span>{previewCurrent ? 'Up to date' : 'Updating…'}</span>
            </div>
            <div className="preview-scroll" aria-busy={!previewCurrent}>
              <SafePreview markdown={previewMarkdown} />
            </div>
            <p className="preview-boundary">HTML is text · images are not fetched · math is source · no MDX execution</p>
          </section>
        </section>
      ) : (
        <div className="editor-loading" role="status">Preparing the stable editor instance…</div>
      )}

      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      <footer className="editor-lab-footer">
        <strong>LAB BOUNDARY</strong>
        <span>Recovery is stored only in this browser. Clearing site data removes it. Do not use this prototype as the sole copy of important writing.</span>
      </footer>
    </section>
  )
}
