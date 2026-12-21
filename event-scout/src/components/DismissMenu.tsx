import { useEffect, useRef, useState } from 'react';
import { EyeOff } from 'lucide-react';
import type { DismissReason } from '../types';
import { DISMISS_REASONS } from '../utils/tags';
import { t } from '../i18n';

interface Props {
  onDismiss: (reason?: DismissReason) => void;
  /** 'icon' = round overlay button on the card image; 'pill' = text button. */
  look?: 'icon' | 'pill';
}

// "Não tenho interesse" asks *why* — the answer decides what the learning loop
// takes from it (server/ranking/learning.js): only "não é a minha praia" counts
// against this kind of event; "longe demais" adjusts distance; the rest just hide it.
export function DismissMenu({ onDismiss, look = 'icon' }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  function choose(reason?: DismissReason) {
    setOpen(false);
    onDismiss(reason);
  }

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      {look === 'icon' ? (
        <button
          onClick={() => setOpen((o) => !o)}
          title={t('dismiss.title')}
          aria-haspopup="menu"
          aria-expanded={open}
          className="p-1.5 rounded-full shadow-sm bg-white/90 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 transition-colors"
        >
          <EyeOff size={15} />
        </button>
      ) : (
        <button
          onClick={() => setOpen((o) => !o)}
          title={t('dismiss.title')}
          aria-haspopup="menu"
          aria-expanded={open}
          className="text-xs font-medium px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
        >
          {t('dismiss.pill')}
        </button>
      )}
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 z-30 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5 text-left"
        >
          <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">{t('dismiss.why')}</p>
          {DISMISS_REASONS.map((r) => (
            <button
              key={r.id}
              role="menuitem"
              data-reason={r.id}
              onClick={() => choose(r.id)}
              className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
            >
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-200">{t(r.labelKey)}</span>
              <span className="block text-[11px] text-slate-400 dark:text-slate-500">{t(r.hintKey)}</span>
            </button>
          ))}
          <button
            role="menuitem"
            data-reason=""
            onClick={() => choose(undefined)}
            className="w-full text-left px-2 py-1.5 mt-0.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800 border-t border-slate-100 dark:border-slate-800 transition-colors"
          >
            {t('dismiss.justHide')}
          </button>
        </div>
      )}
    </div>
  );
}
