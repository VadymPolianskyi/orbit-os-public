import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backendPort = process.env.BACKEND_PORT ? parseInt(process.env.BACKEND_PORT) : 8745

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5175,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${backendPort}`,
        changeOrigin: true,
      },
      // The person's language (src/i18n/lang.ts); Caddy routes /__sync the same in production.
      '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`,
    },
  },
})
