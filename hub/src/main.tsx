import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { initLang } from './i18n/lang'
import { isTrustedOrigin } from './utils/origin'

// The person's language: the sync server's answer (/__sync/me), and any app that changes it.
void initLang({ source: 'orbit-hub', isFromHub: (e) => isTrustedOrigin(e.origin) })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
