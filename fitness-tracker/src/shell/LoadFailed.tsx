// SHARED FILE: identical in every app that has src/shell/.
import { shell } from '../i18n/dict/shell';
import { makeT } from '../i18n/lang';

const t = makeT(shell);

/** Shown instead of a page whose code didn't download. */
export function LoadFailed() {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-24 text-center text-sm text-slate-600 dark:text-slate-300">
      <p>{t('shell.failed')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-xl bg-slate-800 px-4 py-2 font-medium text-white dark:bg-slate-100 dark:text-slate-900"
      >
        {t('shell.retry')}
      </button>
    </div>
  );
}
