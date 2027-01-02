import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import {
  pickToastEventSound,
  resolveToastSoundConfig,
  type ResolvedToastSoundConfig,
  type ToastSoundConfig,
  type ToastTone,
} from './toast-sounds'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastPayload {
  title?: string
  message: string
  duration?: number
  actions?: ToastAction[]
  /** Optional named event sound key (for example `login` / `logout`). */
  sound?: string
}

export type ToastContent = string | ToastPayload

export type ToastOptions = ToastPayload & {
  tone?: ToastTone
}

export interface ToastApi {
  push: (content: ToastOptions | string) => number
  success: (content: ToastContent) => number
  error: (content: ToastContent) => number
  warning: (content: ToastContent) => number
  info: (content: ToastContent) => number
  dismiss: (id: number) => void
  clear: () => void
}

interface ToastRecord {
  id: number
  tone: ToastTone
  title: string
  message: string
  duration: number
  actions: ToastAction[]
}

const DEFAULT_TITLES: Record<ToastTone, string> = {
  info: '提示',
  success: '操作成功',
  warning: '注意事项',
  error: '操作失败',
}

const DEFAULT_DURATIONS: Record<ToastTone, number> = {
  info: 4800,
  success: 4200,
  warning: 6500,
  error: 8000,
}

const TONE_LABELS: Record<ToastTone, string> = {
  info: 'INFO',
  success: 'SUCCESS',
  warning: 'WARNING',
  error: 'ERROR',
}

const MAX_TOASTS = 4
const EXIT_MS = 210

const ToastContext = createContext<ToastApi | null>(null)

function normalizeContent(content: ToastContent): ToastPayload {
  if (typeof content === 'string') return { message: content }
  return content
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastRecord
  onDismiss: (id: number) => void
}) {
  const [paused, setPaused] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const remainingRef = useRef(toast.duration)
  const startedAtRef = useRef(0)
  const leavingRef = useRef(false)
  const exitTimerRef = useRef<number | undefined>(undefined)

  const beginClose = useCallback(() => {
    if (leavingRef.current) return
    leavingRef.current = true
    setLeaving(true)
    exitTimerRef.current = window.setTimeout(() => onDismiss(toast.id), EXIT_MS)
  }, [onDismiss, toast.id])

  useEffect(() => {
    if (toast.duration <= 0 || paused || leaving) return
    startedAtRef.current = Date.now()
    const timer = window.setTimeout(beginClose, Math.max(0, remainingRef.current))
    return () => {
      window.clearTimeout(timer)
      if (!leavingRef.current) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current))
      }
    }
  }, [beginClose, leaving, paused, toast.duration])

  useEffect(() => () => {
    if (exitTimerRef.current !== undefined) window.clearTimeout(exitTimerRef.current)
  }, [])

  function runAction(action: ToastAction) {
    action.onClick()
    beginClose()
  }

  const progressStyle = toast.duration > 0
    ? {
        animationDuration: `${toast.duration}ms`,
        animationPlayState: paused ? 'paused' : 'running',
      } satisfies CSSProperties
    : undefined

  return (
    <article
      className={`console-toast${leaving ? ' is-leaving' : ''}`}
      data-tone={toast.tone}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false)
      }}
    >
      <span className="console-toast-marker" aria-hidden="true" />
      <div className="console-toast-content">
        <span className="console-toast-eyebrow">
          NORTHFRAME / {TONE_LABELS[toast.tone]}
        </span>
        <strong className="console-toast-title">{toast.title}</strong>
        <p className="console-toast-message">{toast.message}</p>
        {toast.actions.length > 0 ? (
          <div className="console-toast-actions">
            {toast.actions.map((action, index) => (
              <button key={`${action.label}-${index}`} type="button" onClick={() => runAction(action)}>
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        className="console-toast-close"
        aria-label="关闭提示"
        title="关闭提示"
        onClick={beginClose}
      >
        ×
      </button>
      {progressStyle ? <span className="console-toast-progress" style={progressStyle} aria-hidden="true" /> : null}
    </article>
  )
}

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastRecord[]
  onDismiss: (id: number) => void
}) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="console-toast-viewport" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body,
  )
}

export function ToastProvider({
  children,
  sound,
}: {
  children: ReactNode
  sound?: ToastSoundConfig | unknown
}) {
  const [toasts, setToasts] = useState<ToastRecord[]>([])
  const idRef = useRef(0)
  const soundConfig = useMemo(() => resolveToastSoundConfig(sound), [sound])
  const soundConfigRef = useRef<ResolvedToastSoundConfig>(soundConfig)
  soundConfigRef.current = soundConfig
  const lastSoundAtRef = useRef(0)

  const playSound = useCallback((tone: ToastTone, event?: string) => {
    const config = soundConfigRef.current
    const url = pickToastEventSound(config, tone, event)
    if (!url || typeof Audio === 'undefined') return
    const now = Date.now()
    if (now - lastSoundAtRef.current < 120) return
    lastSoundAtRef.current = now
    try {
      const audio = new Audio(url)
      audio.preload = 'auto'
      audio.volume = config.volume
      void audio.play().catch(() => undefined)
    } catch {
      // Audio playback is best-effort and may be blocked before user gesture.
    }
  }, [])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback((input: ToastOptions | string) => {
    const content = normalizeContent(input)
    const tone: ToastTone = typeof input !== 'string' && input.tone ? input.tone : 'info'
    const id = ++idRef.current
    const actions = typeof content === 'object' && Array.isArray(content.actions)
      ? content.actions.slice(0, 2)
      : []
    const record: ToastRecord = {
      id,
      tone,
      title: (typeof content === 'object' && content.title?.trim()) || DEFAULT_TITLES[tone],
      message: content.message,
      duration: typeof content === 'object' && typeof content.duration === 'number'
        ? Math.max(0, content.duration)
        : DEFAULT_DURATIONS[tone],
      actions,
    }
    setToasts((current) => [...current, record].slice(-MAX_TOASTS))
    playSound(tone, typeof content === 'object' ? content.sound : undefined)
    return id
  }, [playSound])

  const api = useMemo<ToastApi>(() => {
    const toneCall = (tone: ToastTone) => (content: ToastContent) => {
      const base = normalizeContent(content)
      return push({ ...base, tone })
    }
    return {
      push,
      success: toneCall('success'),
      error: toneCall('error'),
      warning: toneCall('warning'),
      info: toneCall('info'),
      dismiss,
      clear: () => setToasts([]),
    }
  }, [dismiss, push])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
