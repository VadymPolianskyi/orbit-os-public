import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { LangRoot } from './LangRoot'
import { ErrorBoundary } from './components/ErrorBoundary'
import { initLang } from './i18n/lang'
import { isFromHub, postToHub } from './utils/orbitHub'

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// The person's language: follow the hub and the sync server (src/i18n/lang.ts).
void initLang({ source: 'orbit-events', postToHub, isFromHub })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LangRoot />
    </ErrorBoundary>
  </StrictMode>,
)
