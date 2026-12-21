import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { keepFocusedFieldVisible } from './utils/keepFocusVisible'
import { initLang } from './i18n/lang'
import { postToHub, isFromHub } from './bridge/orbitHub'
import { LangRoot } from './App.tsx'

// Tablets/phones: keep the field being typed in above the on-screen keyboard.
keepFocusedFieldVisible()

// The person's language (EN/PT): from the sync server, then kept in step with the hub.
void initLang({ source: 'orbit-saude', postToHub, isFromHub })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangRoot />
  </StrictMode>,
)
