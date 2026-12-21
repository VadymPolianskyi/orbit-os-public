import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { t } from '../../i18n';

interface Props {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** "Open …" link in the corner. */
  onOpen?: () => void;
  openLabel?: string;
  className?: string;
  children: ReactNode;
}

/** One home-page card: title row, optional "open app" link, body. */
export function Card({ title, subtitle, icon, onOpen, openLabel, className = '', children }: Props) {
  return (
    <section
      className={`bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm p-5 sm:p-6 flex flex-col gap-4 min-w-0 ${className}`}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && <span className="mt-0.5 text-slate-400 dark:text-slate-500 flex-shrink-0">{icon}</span>}
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100 leading-tight">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {onOpen && (
          <button
            onClick={onOpen}
            className="group flex-shrink-0 inline-flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
          >
            {openLabel ?? t('card.open')}
            <ArrowUpRight size={13} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

/** Placeholder body while an app hasn't sent its summary yet, or a note that it never did. */
export function CardState({ loading, error, empty }: { loading?: boolean; error?: string | null; empty?: string }) {
  if (loading) {
    return (
      <div className="space-y-2.5 py-2" aria-label={t('card.loading')}>
        <div className="h-3 w-2/3 rounded-full bg-slate-100 dark:bg-slate-800 animate-pulse" />
        <div className="h-3 w-1/2 rounded-full bg-slate-100 dark:bg-slate-800 animate-pulse" />
        <div className="h-24 rounded-2xl bg-slate-50 dark:bg-slate-800/60 animate-pulse" />
      </div>
    );
  }
  if (error) return <p className="text-sm text-red-500 dark:text-red-400 py-4">{t('card.error', { error })}</p>;
  return <p className="text-sm text-slate-400 dark:text-slate-500 py-4">{empty ?? t('card.empty')}</p>;
}
