import { createRoot } from 'react-dom/client'
import { App } from './app'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import 'katex/dist/katex.min.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')
createRoot(root).render(<App />)
