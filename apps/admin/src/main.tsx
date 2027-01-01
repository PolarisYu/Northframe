import { createRoot } from 'react-dom/client'
import { App } from './app'
import { ToastProvider } from './toast'
import type { ToastSoundConfig } from './toast-sounds'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import 'katex/dist/katex.min.css'
import './styles.css'

type AdminRuntimeConfig = {
  toastSounds?: ToastSoundConfig
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

// Optional host hook: a same-origin runtime script may set
// window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds before the app boots.
// Public builds bundle no audio files.
const runtimeConfig = (window as Window & { __NORTHFRAME_ADMIN_CONFIG__?: AdminRuntimeConfig }).__NORTHFRAME_ADMIN_CONFIG__
const toastSounds = runtimeConfig?.toastSounds

createRoot(root).render(
  <ToastProvider sound={toastSounds}>
    <App />
  </ToastProvider>,
)
