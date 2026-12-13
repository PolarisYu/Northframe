import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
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
