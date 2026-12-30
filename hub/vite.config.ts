import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5176,
    strictPort: true,
    // Who is signed in comes from sync-server (port 8749); Caddy routes /__sync the same
    // way in production.
    proxy: {
      '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`,
      '/__drive': `http://127.0.0.1:${process.env.DRIVE_PORT || 8753}`,
    },
  },
  preview: {
    proxy: {
      '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`,
      '/__drive': `http://127.0.0.1:${process.env.DRIVE_PORT || 8753}`,
    },
  },
})
