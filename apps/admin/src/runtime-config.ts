import type { ToastSoundConfig } from './toast-sounds'

export interface AdminDemoConfig {
  enabled?: boolean
  title?: string
  notice?: string
  username?: string
  password?: string
  limitations?: string[]
  adminUrl?: string
}

export interface AdminRuntimeConfig {
  toastSounds?: ToastSoundConfig
  demo?: AdminDemoConfig
}

export function readAdminRuntimeConfig(): AdminRuntimeConfig {
  if (typeof window === 'undefined') return {}
  const raw = (window as Window & { __NORTHFRAME_ADMIN_CONFIG__?: unknown }).__NORTHFRAME_ADMIN_CONFIG__
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return raw as AdminRuntimeConfig
}

export function readAdminDemoConfig(): AdminDemoConfig | null {
  const demo = readAdminRuntimeConfig().demo
  if (!demo || typeof demo !== 'object' || Array.isArray(demo)) return null
  if (demo.enabled === false) return null
  return demo
}
