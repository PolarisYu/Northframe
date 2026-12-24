export type LayoutPreference = 'auto' | 'single' | 'split'
export type ResolvedLayout = 'single' | 'split'
export type EditorChrome = 'compact' | 'desktop'

export const LAYOUT_STORAGE_KEY = 'nf-editor-layout'

export function parseLayoutPreference(value: string | null | undefined): LayoutPreference {
  return value === 'single' || value === 'split' ? value : 'auto'
}

export function readStoredLayoutPreference(): LayoutPreference {
  try {
    return parseLayoutPreference(window.localStorage.getItem(LAYOUT_STORAGE_KEY))
  } catch {
    return 'auto'
  }
}

export function storeLayoutPreference(preference: LayoutPreference) {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, preference)
  } catch {
    // Private browsing or disabled storage keeps the in-memory preference.
  }
}

export interface LayoutEnvironment {
  preference: LayoutPreference
  width: number
  height: number
  userAgent: string
  coarsePointer: boolean
  maxTouchPoints: number
  mobileHint?: boolean
}

export interface LayoutDecision {
  layout: ResolvedLayout
  chrome: EditorChrome
  mobile: boolean
  reason: 'narrow' | 'touch' | 'mobile-ua' | 'wide' | 'compact-window' | 'preference'
}

export function detectMobile(env: LayoutEnvironment) {
  const uaMobile =
    env.mobileHint === true ||
    /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(env.userAgent)
  const touch = env.coarsePointer || env.maxTouchPoints > 0
  const narrow = env.width <= 760
  const portrait = env.height > env.width

  if (narrow) return { mobile: true, reason: 'narrow' as const }
  if (touch && env.width < 1024) return { mobile: true, reason: 'touch' as const }
  if (touch && portrait) return { mobile: true, reason: 'touch' as const }
  if (uaMobile && env.width < 1024) return { mobile: true, reason: 'mobile-ua' as const }
  return { mobile: false, reason: null }
}

/**
 * Auto layout keeps a long, narrow device on the single-column IR editor and
 * gives wide desktop windows an IR + preview split. Explicit preferences still
 * respect the device: a phone never gets a cramped split view.
 */
export function resolveEditorLayout(env: LayoutEnvironment): LayoutDecision {
  const detection = detectMobile(env)
  const mobile = detection.mobile
  let layout: ResolvedLayout
  let reason: LayoutDecision['reason']

  if (env.preference === 'single') {
    layout = 'single'
    reason = 'preference'
  } else if (env.preference === 'split') {
    layout = mobile ? 'single' : 'split'
    reason = 'preference'
  } else {
    const wide = !mobile && env.width >= 1024 && env.width / Math.max(env.height, 1) >= 1.05
    layout = wide ? 'split' : 'single'
    reason = wide ? 'wide' : 'compact-window'
  }

  return {
    layout,
    chrome: mobile ? 'compact' : 'desktop',
    mobile,
    reason: mobile && env.preference === 'auto' ? detection.reason ?? reason : reason,
  }
}

export function readLayoutEnvironment(
  preference: LayoutPreference,
  windowObject: Window = window,
): LayoutEnvironment {
  const navigatorObject = windowObject.navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  return {
    preference,
    width: windowObject.innerWidth,
    height: windowObject.innerHeight,
    userAgent: navigatorObject.userAgent ?? '',
    coarsePointer: windowObject.matchMedia('(pointer: coarse)').matches,
    maxTouchPoints: navigatorObject.maxTouchPoints ?? 0,
    mobileHint: navigatorObject.userAgentData?.mobile ?? false,
  }
}
