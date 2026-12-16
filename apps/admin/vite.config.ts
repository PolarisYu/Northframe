import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vite's React refresh preamble is injected inline in dev only. The source
// index.html and production bundle keep the strict script-src 'self' policy.
const devCsp = {
  name: 'northframe-dev-csp',
  apply: 'serve' as const,
  transformIndexHtml(html: string) {
    return html
      .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
      .replace("connect-src 'self'", "connect-src 'self' ws:")
  },
}

export default defineConfig({
  plugins: [react(), devCsp],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      // Keep the browser's Host so the service's admin-hostname isolation still
      // applies when the admin is reachable through a non-loopback address.
      '/api': { target: 'http://127.0.0.1:4100', changeOrigin: false },
      '/media': { target: 'http://127.0.0.1:4100', changeOrigin: false },
    },
  },
  build: {
    sourcemap: false,
    // Keep fonts and other assets as files: the admin CSP is `font-src 'self'`,
    // so Vite's small-asset data: inlining would be blocked.
    assetsInlineLimit: 0,
  },
})
