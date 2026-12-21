// EN | PT switch. SHARED FILE: identical in every React app (src/i18n/LangSwitch.tsx).
import { setLang, useLang, type Lang } from './lang';

const LABELS: Record<Lang, { short: string; name: string }> = {
  en: { short: 'EN', name: 'English' },
  pt: { short: 'PT', name: 'Português' },
};

/** Switch the person's language (saved as theirs, followed by the hub and every app). */
export function LangSwitch({ className = '' }: { className?: string }) {
  const lang = useLang();
  return (
    <div
      role="group"
      aria-label={lang === 'pt' ? 'Idioma' : 'Language'}
      className={`inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs font-semibold ${className}`}
    >
      {(Object.keys(LABELS) as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => void setLang(l)}
          aria-pressed={lang === l}
          title={LABELS[l].name}
          className={`px-2 py-1 rounded-md transition-colors ${
            lang === l
              ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'
          }`}
        >
          {LABELS[l].short}
        </button>
      ))}
    </div>
  );
}
