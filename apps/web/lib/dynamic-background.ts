export const DYNAMIC_BACKGROUND_BREAKPOINT = 1024
export const DYNAMIC_BACKGROUND_STORAGE_KEY = 'nf-dynamic-bg'
export const DYNAMIC_BACKGROUND_QUERY = `(min-width: ${DYNAMIC_BACKGROUND_BREAKPOINT}px)`

/** Reads a visitor's remembered choice; falls back to the build-time default. */
export function resolveDynamicBackgroundPreference(stored: string | null, defaultOn: boolean) {
  if (stored === 'on') return true
  if (stored === 'off') return false
  return defaultOn
}

/** Dynamic backgrounds are currently enabled only for wide desktop viewports. */
export function isDynamicBackgroundEligible(width: number) {
  return width >= DYNAMIC_BACKGROUND_BREAKPOINT
}

/** Automatic display is limited to the home page; inner pages default off. */
export function isDynamicBackgroundHomePath(pathname: string) {
  return pathname === '/'
}

export function dynamicBackgroundAriaLabel(label: string, on: boolean) {
  return `${label} 动态背景：${on ? '已开启，点击关闭' : '已关闭，点击开启'}`
}
