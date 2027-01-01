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
}

export interface ResolvedToastSoundConfig {
  enabled: boolean
  volume: number
  sounds: Record<ToastTone, string[]>
}

const TONES: ToastTone[] = ['info', 'success', 'warning', 'error']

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
  return {
    enabled: raw.enabled !== false && hasAny,
    volume: normalizeVolume(raw.volume),
    sounds,
  }
}

export function pickToastSound(
  config: ResolvedToastSoundConfig,
  tone: ToastTone,
  random = Math.random,
) {
  if (!config.enabled) return null
  const list = config.sounds[tone]
  if (!list || list.length === 0) return null
  const roll = typeof random === 'function' ? random() : 0
  const normalized = Number.isFinite(roll) ? Math.max(0, Math.min(0.999999, roll)) : 0
  return list[Math.floor(normalized * list.length)] ?? null
}
