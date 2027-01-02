export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export type ToastSoundSource = string | string[]

export interface ToastSoundConfig {
  enabled?: boolean
  /** 0–1; defaults to 0.65. */
  volume?: number
  /** Fallback sounds used when a tone has no dedicated sound. */
  default?: ToastSoundSource
  info?: ToastSoundSource
  success?: ToastSoundSource
  warning?: ToastSoundSource
  error?: ToastSoundSource
  /**
   * Optional named event sounds (for example `login` / `logout`). An event
   * plays its dedicated sound when present, otherwise falls back to its tone.
   */
  events?: Record<string, ToastSoundSource>
}

export interface ResolvedToastSoundConfig {
  enabled: boolean
  volume: number
  sounds: Record<ToastTone, string[]>
  events: Record<string, string[]>
}

const TONES: ToastTone[] = ['info', 'success', 'warning', 'error']
const EVENT_KEY = /^[a-z][a-z0-9_-]{0,31}$/
const MAX_EVENT_KEYS = 32

function normalizeVolume(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.65
  return Math.max(0, Math.min(1, value))
}

function normalizeUrl(value: unknown) {
  if (typeof value !== 'string') return ''
  const url = value.trim()
  if (!url || /^(?:javascript|vbscript):/i.test(url)) return ''
  return url
}

function normalizeSoundList(value: unknown, limit = 16) {
  const values = Array.isArray(value) ? value : [value]
  const result: string[] = []
  for (const item of values) {
    const url = normalizeUrl(item)
    if (url && !result.includes(url)) result.push(url)
    if (result.length >= limit) break
  }
  return result
}

function normalizeEventKey(value: string) {
  const key = value.trim().toLowerCase()
  return EVENT_KEY.test(key) ? key : ''
}

export function normalizeToastSoundEventKey(value: unknown) {
  return typeof value === 'string' ? normalizeEventKey(value) : ''
}

function normalizeEvents(value: unknown) {
  const events: Record<string, string[]> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return events
  let accepted = 0
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const key = normalizeEventKey(rawKey)
    if (!key || Object.prototype.hasOwnProperty.call(events, key)) continue
    const list = normalizeSoundList(rawValue)
    if (list.length === 0) continue
    events[key] = list
    accepted += 1
    if (accepted >= MAX_EVENT_KEYS) break
  }
  return events
}

/**
 * Validate the optional user-supplied notification sound configuration.
 * The public repository ships no audio assets; hosts can inject URLs through
 * `ToastProvider` or `window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds`.
 */
export function resolveToastSoundConfig(input: unknown): ResolvedToastSoundConfig {
  const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {}
  const fallback = normalizeSoundList(raw.default)
  const sounds = {} as Record<ToastTone, string[]>
  let hasAny = false
  for (const tone of TONES) {
    const dedicated = normalizeSoundList(raw[tone])
    const list = dedicated.length > 0 ? dedicated : [...fallback]
    sounds[tone] = list
    if (list.length > 0) hasAny = true
  }
  const events = normalizeEvents(raw.events)
  if (Object.keys(events).length > 0) hasAny = true
  return {
    enabled: raw.enabled !== false && hasAny,
    volume: normalizeVolume(raw.volume),
    sounds,
    events,
  }
}

function pickFromList(list: string[] | undefined, random: () => number) {
  if (!list || list.length === 0) return null
  const roll = typeof random === 'function' ? random() : 0
  const normalized = Number.isFinite(roll) ? Math.max(0, Math.min(0.999999, roll)) : 0
  return list[Math.floor(normalized * list.length)] ?? null
}

export function pickToastSound(
  config: ResolvedToastSoundConfig,
  tone: ToastTone,
  random = Math.random,
) {
  if (!config.enabled) return null
  return pickFromList(config.sounds[tone], random)
}

/**
 * Pick a dedicated named-event sound first (for example login/logout) and
 * fall back to the toast tone when that event has no configured sound.
 */
export function pickToastEventSound(
  config: ResolvedToastSoundConfig,
  tone: ToastTone,
  event: unknown,
  random = Math.random,
) {
  if (!config.enabled) return null
  const key = normalizeToastSoundEventKey(event)
  if (key) {
    const dedicated = pickFromList(config.events[key], random)
    if (dedicated) return dedicated
  }
  return pickToastSound(config, tone, random)
}
