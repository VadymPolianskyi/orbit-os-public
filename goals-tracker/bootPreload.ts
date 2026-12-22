import type { Plugin } from 'vite'

// SHARED FILE: identical in finance-tracker, investment-tracker, fitness-tracker and
// goals-tracker. The app's own code loads only after the sync boot has written the data the
// stores read (see main.tsx), so the browser used to find out about those files only then:
// download after download. This lists them in index.html, so they arrive (without running)
// while the data is being fetched.
export function bootPreload(): Plugin {
  return {
    name: 'orbit-boot-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, chunk: entry }) {
        if (!bundle || !entry) return
        const files = new Set<string>()
        const add = (file: string) => {
          const c = bundle[file]
          if (files.has(file) || !c || c.type !== 'chunk') return
          files.add(file)
          c.imports.forEach(add)
        }
        // A store in the files that run at once would read localStorage before the sync boot
        // writes it, and could then save stale data over the server's: refuse such a build.
        add(entry.fileName)
        for (const file of files) {
          const c = bundle[file]
          const store = c?.type === 'chunk' && c.moduleIds.find((id) => /\/src\/store\/\w+Store\.ts$/.test(id))
          if (store) this.error(`${store} would load before the sync boot (see src/main.tsx)`)
        }
        // Only what main.tsx itself imports: App and the stores, not each page.
        entry.dynamicImports.forEach((file) => {
          const c = bundle[file]
          if (c?.type === 'chunk' && !/legacyMigrations/.test(c.name)) add(file)
        })
        return [...files]
          .filter((file) => file !== entry.fileName && !html.includes(file))
          .map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${file}` }, injectTo: 'head' as const }))
      },
    },
  }
}

/**
 * Libraries in files of their own: they change rarely, so a deploy doesn't make every phone
 * download them again. Icons go in one file, or each would be a request of its own.
 * Never group the app's own code (src/): the stores read localStorage the moment their file
 * runs, so a file main.tsx needs at once must not contain one (see main.tsx).
 */
export const vendorChunks = {
  groups: [
    { name: 'react', test: /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\// },
    { name: 'icons', test: /node_modules\/lucide-react\// },
    { name: 'dates', test: /node_modules\/date-fns\// },
  ],
}
