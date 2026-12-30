import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { investmentSync, SYNC_ENABLED } from './sync/appSync'
import { setMe } from './sync/people'
import { initLang, useLang } from './i18n/lang'
import { postToHub, isFromHub } from './utils/orbitHub'
import { onUnpark } from './shell/parked'

// The person's language (EN/PT): follows the hub while embedded, saved per person on the sync server.
void initLang({ source: 'orbit-investment', postToHub, isFromHub })

/** The whole tree re-mounts when the language changes, so every t() call re-reads it. */
// eslint-disable-next-line react-refresh/only-export-components -- entry file, never hot-swapped as a module
function LangRoot({ App }: { App: ComponentType }) {
  const lang = useLang()
  return <App key={lang} />
}

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// Nothing that imports a store may be imported statically here: Zustand's persist reads
// localStorage the moment a store module is evaluated, so everything that writes
// localStorage first (the sync boot, or the legacy migrations) must finish before App and
// the stores load. That is why App is a dynamic import at the end.
//
// (Before sync this file re-ran `persist.rehydrate()` on six stores after the migrations,
// because App was imported statically and the stores had already read the stale data.
// Loading App afterwards removes that whole window.)
async function start() {
  if (SYNC_ENABLED) {
    // Shared household document (see src/sync/appSync.ts). Replaces the migrations below.
    const result = await investmentSync.boot()
    setMe(result.me)
  } else {
    const { runLegacyMigrations } = await import('./legacyMigrations')
    runLegacyMigrations()
  }
  const [{ default: App }, { ALL_PERSISTED_STORES }] = await Promise.all([
    import('./App.tsx'),
    import('./sync/persistedStores'),
  ])
  if (SYNC_ENABLED) {
    investmentSync.attach(ALL_PERSISTED_STORES)
    onUnpark(() => void investmentSync.poll()) // opened for the first time: catch up at once
  }
  // fillCuratedAssetProfiles imports a store, so that one store read localStorage before
  // the migrations ran: re-read every store once more before anything renders.
  else await Promise.all(ALL_PERSISTED_STORES.map((s) => s.persist.rehydrate()))
  // The Plan page's typed figures used to stay in one browser. Not while offline: the server's come first.
  if (!SYNC_ENABLED || investmentSync.getStatus().state === 'synced') {
    void import('./store/planOverridesStore').then(({ adoptOldPlans }) => adoptOldPlans())
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LangRoot App={App} />
    </StrictMode>,
  )
}

void start()
