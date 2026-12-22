import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { fitnessSync, SYNC_ENABLED } from './sync/appSync'
import { setMe } from './sync/people'
import { initLang } from './i18n/lang'
import { postToHub, isFromHub } from './bridge/orbitHub'
import { onUnpark } from './shell/parked'

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// The stores read localStorage the moment their modules load, so the sync boot (which
// writes this person's document there) has to finish first: App, and with it every
// store, is a dynamic import after it.
async function start() {
  void initLang({ source: 'orbit-fitness', postToHub, isFromHub })
  if (SYNC_ENABLED) {
    const result = await fitnessSync.boot()
    setMe(result.me)
  }
  const [{ default: LangRoot }, { ALL_PERSISTED_STORES }] = await Promise.all([
    import('./LangRoot.tsx'),
    import('./sync/persistedStores'),
  ])
  if (SYNC_ENABLED) {
    fitnessSync.attach(ALL_PERSISTED_STORES)
    onUnpark(() => void fitnessSync.poll()) // opened for the first time: catch up at once
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LangRoot />
    </StrictMode>,
  )
}

void start()
