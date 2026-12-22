import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { backupPlugin } from './vite-backup/plugin'
import { bootPreload, vendorChunks } from './bootPreload.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), backupPlugin(), bootPreload()],
  build: { rolldownOptions: { output: { codeSplitting: vendorChunks } } },
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 5177,
    strictPort: true,
    proxy: {
      // The household's shared data lives in sync-server (port 8749); Caddy routes /__sync
      // the same way in production. See src/sync/syncClient.ts.
      '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}`,
      // Yahoo Finance sends no CORS headers, so the browser can't call it
      // directly. This used to go through free public CORS proxies, whose
      // shared egress IPs are permanently rate-limited by Yahoo (and which
      // rot every few months — see src/utils/yahoo.ts). The dev server is
      // already running for this app, so it can do the one thing a browser
      // can't: make the request itself, from this machine's own IP, with no
      // third party and no CORS involved at all.
      //
      // `changeOrigin` makes Yahoo see its own Host header; the explicit
      // User-Agent matters because Yahoo serves a bot challenge to clients
      // that don't send a browser-ish one.
      // Nasdaq's quote API has no CORS headers either, and wants a browser-ish
      // User-Agent. B3's does send CORS headers, so it is called directly and
      // keeps working even without a dev server — see src/utils/quoteFeeds.ts.
      '/nasdaq': {
        target: 'https://api.nasdaq.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nasdaq/, ''),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
          Accept: 'application/json,text/plain,*/*',
        },
      },
      // CoinGecko's keyless tier answers server-side requests (curl) but kept
      // refusing the same calls from the browser (no CORS headers on its 429s),
      // which left the history rebuild without prices for coins Binance lacks.
      '/coingecko': {
        target: 'https://api.coingecko.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/coingecko/, ''),
        headers: { Accept: 'application/json' },
      },
      '/yahoo': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/yahoo/, ''),
        headers: {
          'User-Agent': 'Mozilla/5.0', // Yahoo answers 429 to a full Chrome UA (and to curl's) but 200 to this one — verified 2026-10,
          Accept: 'application/json,text/plain,*/*',
        },
      },
      // Bing News RSS, used for the Stock/Crypto asset detail page's "Latest
      // news" card (src/utils/assetNews.ts). No CORS headers either, so same
      // deal as Nasdaq/Yahoo above: proxied through the dev server instead of
      // fetched client-side. See assetNews.ts's own doc comment for why this
      // is the news source (tried Google News and CryptoCompare first).
      '/bingnews': {
        target: 'https://www.bing.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/bingnews/, ''),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        },
      },
    },
  },
  preview: {
    proxy: { '/__sync': `http://127.0.0.1:${process.env.SYNC_PORT || 8749}`, '/__ai': `http://127.0.0.1:${process.env.AI_PORT || 8752}` },
  },
})
