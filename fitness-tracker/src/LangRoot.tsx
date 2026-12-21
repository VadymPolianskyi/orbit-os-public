import App from './App'
import { useLang } from './i18n/lang'

/** A language switch re-mounts the whole tree, so every t() call renders again. */
export default function LangRoot() {
  const lang = useLang()
  return <App key={lang} />
}
