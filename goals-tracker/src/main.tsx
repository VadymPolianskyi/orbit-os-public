import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { goalsSync, SYNC_ENABLED } from './sync/appSync'
import { setMe } from './sync/people'
import { initLang } from './i18n/lang'
import { isFromHub, postToHub } from './bridge/orbitHub'
import { onUnpark } from './shell/parked'

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// The stores read localStorage the moment their modules load, so the sync boot (which
// writes this person's document there) has to finish first: App, and with it every
// store, is a dynamic import after it.
async function start() {
  // The person's language: the sync server's answer and the hub (src/i18n/lang.ts).
  void initLang({ source: 'orbit-goals', postToHub, isFromHub })
  if (SYNC_ENABLED) {
    const result = await goalsSync.boot()
    setMe(result.me)
  }
  const [{ default: LangRoot }, { ALL_PERSISTED_STORES }] = await Promise.all([
    import('./LangRoot.tsx'),
    import('./sync/persistedStores'),
  ])
  if (SYNC_ENABLED) {
    goalsSync.attach(ALL_PERSISTED_STORES)
    onUnpark(() => void goalsSync.poll()) // opened for the first time: catch up at once
  }
  if (SYNC_ENABLED) {
    // Files attached before they lived on the server: only the browser that has them can send them.
    void Promise.all([import('./utils/attachmentStorage'), import('./store/goalStore')]).then(([{ moveAttachmentsToServer }, { useGoalStore }]) =>
      moveAttachmentsToServer({ goals: () => useGoalStore.getState().goals, setFileId: useGoalStore.getState().setAttachmentFileId }),
    )
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LangRoot />
    </StrictMode>,
  )
}

void start()
