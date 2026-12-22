import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { vendorChunks } from './bootPreload.ts'

// The API (saude/server, :8748) is reached through this proxy, so the app only
// ever talks to its own origin — same in the hub iframe and standalone.
const API = process.env.SAUDE_API || 'http://127.0.0.1:8748'

export default defineConfig({
  plugins: [react()],
  build: { rolldownOptions: { output: { codeSplitting: vendorChunks } } },
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5180,
    strictPort: true,
    proxy: {
      '/api': { target: API, changeOrigin: false },
      // The person's language (src/i18n/lang.ts); Caddy routes /__sync the same in production.
      '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}`,
    },
  },
})
