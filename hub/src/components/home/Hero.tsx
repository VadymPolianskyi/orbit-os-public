import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Insight } from '../../types';
import { locale, t } from '../../i18n';
import { familyName, firstName, greeting } from '../../utils/home';

interface Props {
  name: string | undefined;
  now: Date;
  /** Things that need someone today (warning insights), shown as chips. */
  alerts: Insight[];
  onAlert: (insight: Insight) => void;
}

export function Hero({ name, now, alerts, onAlert }: Props) {
  const first = firstName(name);
  const family = familyName(name);
  const date = now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 dark:from-indigo-950 dark:via-violet-950 dark:to-fuchsia-950 dark:border dark:border-violet-900/60 text-white px-6 py-7 sm:px-8 sm:py-9 shadow-lg shadow-indigo-500/20 dark:shadow-none">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute right-24 -bottom-24 h-56 w-56 rounded-full bg-fuchsia-300/20 blur-3xl" />
      <p className="relative text-xs sm:text-sm font-medium uppercase tracking-[0.18em] text-white/70">
        {family ? t('hero.household', { family }) : t('hero.ourHome')} · {date}
      </p>
      <h1 className="relative mt-2 text-2xl sm:text-4xl font-bold tracking-tight">
        {greeting(now)}
        {first ? `, ${first}` : ''}! 👋
      </h1>
      <p className="relative mt-2 text-sm sm:text-base text-white/80 max-w-xl">
        {t('hero.welcome')}
      </p>

      <div className="relative mt-5 flex flex-wrap gap-2">
        {alerts.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs sm:text-sm font-medium backdrop-blur">
            <CheckCircle2 size={15} /> {t('hero.allGood')}
          </span>
        ) : (
          alerts.map((a) => (
            <button
              key={a.id}
              onClick={() => onAlert(a)}
              title={a.description}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs sm:text-sm font-medium backdrop-blur transition-colors text-left"
            >
              <AlertTriangle size={14} className="text-amber-200 flex-shrink-0" />
              <span>{a.title}</span>
            </button>
          ))
        )}
      </div>
    </section>
  );
}
