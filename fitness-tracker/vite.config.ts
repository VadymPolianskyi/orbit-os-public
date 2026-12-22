import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5178,
    strictPort: true,
    // Each person's data lives in sync-server (port 8749); Caddy routes /__sync the same
    // way in production. See src/sync/syncClient.ts.
    proxy: { '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}` },
  },
  preview: {
    proxy: { '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}` },
  },
})
