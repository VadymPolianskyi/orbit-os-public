import type { ComponentType } from 'react'
import { useLang } from './i18n/lang'

// The whole tree re-mounts when the person switches language, so every t() call
// (and every date formatted with locale()) reads the new language.
export default function LangRoot({ App }: { App: ComponentType }) {
  const lang = useLang()
  return <App key={lang} />
}
