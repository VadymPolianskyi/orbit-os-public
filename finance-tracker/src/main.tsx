import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { seedIfEmpty } from './seed'
import { financeSync, SYNC_ENABLED } from './sync/appSync'
import { setMe } from './sync/people'
import { initLang } from './i18n/lang'
import LangRoot from './LangRoot'
import { postToHub, isFromHub } from './utils/orbitHub'
import { addRecommendedCategories } from './migrations/addRecommendedCategories'
import { addElectronicsCategory } from './migrations/addElectronicsCategory'
import { dedupeCategoryIds } from './migrations/dedupeCategoryIds'
import { dedupeStoredIds } from './migrations/dedupeStoredIds'
import { fixAluguelSubcategoryParent } from './migrations/fixAluguelSubcategoryParent'
import { onUnpark } from './shell/parked'

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// The seed and these one-off repairs write browser storage directly. With sync on, the
// data comes from the server instead, already seeded and repaired by the browser that
// first uploaded it, so they must not run: on a fresh browser (Joyce's) they would
// re-seed the Excel sample data and replay old fixes over the shared document.
function runLocalSeedAndMigrations() {
  seedIfEmpty()
  addRecommendedCategories()
  addElectronicsCategory()
  dedupeCategoryIds()
  dedupeStoredIds()
  fixAluguelSubcategoryParent()
}


async function start() {
  void initLang({ source: 'orbit-finance', postToHub, isFromHub })
  if (SYNC_ENABLED) {
    const result = await financeSync.boot()
    setMe(result.me)
  } else {
    runLocalSeedAndMigrations()
  }
  // Always: a repair with no flag that is safe to run on any data (see CLAUDE.md).
  dedupeStoredIds()

  // `App` is imported dynamically, not statically, so this whole module graph
  // (and every Zustand store it touches — categoryStore, financialStore, ...)
  // only starts loading AFTER every migration above has already finished
  // mutating localStorage. A static `import App from './App.tsx'` gets hoisted
  // by the module system and evaluated before any of the plain function calls
  // above run — which used to mean a migration's very first run wrote the
  // correct data to localStorage, but the app's stores had already hydrated
  // from the stale pre-migration data moments earlier in that same page load,
  // so the fix silently only became visible on a *second* refresh.
  const [{ default: App }, { ALL_PERSISTED_STORES }] = await Promise.all([import('./App.tsx'), import('./store/backup.ts')])
  if (SYNC_ENABLED) {
    financeSync.attach(ALL_PERSISTED_STORES)
    onUnpark(() => void financeSync.poll()) // opened for the first time: catch up at once
  }
  // A fatura follows the charges logged on its card (after attach, so its writes are synced).
  const { startFaturaFollowsCharges } = await import('./store/faturaFollowsChargesRunner.ts')
  startFaturaFollowsCharges()
  const { startLessonTemplates } = await import('./store/lessonTemplates.ts')
  startLessonTemplates()
  const { startWalletCategories } = await import('./store/walletActions.ts')
  startWalletCategories()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LangRoot App={App} />
    </StrictMode>,
  )
}

void start()
