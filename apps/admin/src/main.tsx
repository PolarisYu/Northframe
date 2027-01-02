import { createRoot } from 'react-dom/client'
import { App } from './app'
import { ToastProvider } from './toast'
import { readAdminRuntimeConfig } from './runtime-config'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import 'katex/dist/katex.min.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

// Optional host hook: a same-origin runtime script may set
// window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds / .demo before the app boots.
// Public builds bundle no audio files or deployment credentials.
const runtimeConfig = readAdminRuntimeConfig()
const toastSounds = runtimeConfig.toastSounds

createRoot(root).render(
  <ToastProvider sound={toastSounds}>
    <App />
  </ToastProvider>,
)
