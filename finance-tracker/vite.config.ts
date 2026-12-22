import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { backupPlugin } from './server/backupPlugin.ts'
import { storeReloadPlugin } from './server/storeReloadPlugin.ts'
import { bootPreload, vendorChunks } from './bootPreload.ts'

// https://vite.dev/config/
export default defineConfig({
  // backupPlugin: disk copies of the app's data, outside the browser and the repo
  // (see server/backupStore.ts) — the protection against losing browser storage.
  // storeReloadPlugin: a store edit reloads the page instead of leaving two store instances.
  plugins: [react(), backupPlugin(), storeReloadPlugin(), bootPreload()],
  build: { rolldownOptions: { output: { codeSplitting: vendorChunks } } },
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5174,
    strictPort: true,
    // The household's data lives in sync-server (port 8749); in production Caddy routes
    // /__sync the same way. See src/sync/syncClient.ts.
    proxy: { '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}` },
  },
  preview: {
    proxy: { '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}` },
  },
})
