import { ShieldAlert, Lightbulb, ListChecks } from 'lucide-react';
import type { CatalogEntry } from '../../utils/vehicleCatalog';
import { milestoneAt, watchAround } from '../../utils/vehicleCatalog';
import { fmtKm } from './format';
import { t, type TKey } from '../../i18n';

const SEVERITY = {
  important: { dot: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300', label: 'garage.guide.important' as TKey },
  attention: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300', label: 'garage.guide.attention' as TKey },
  info: { dot: 'bg-sky-500', chip: 'bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300', label: 'garage.guide.watch' as TKey },
} as const;

/**
 * "What happens at the km I'm at": the next scheduled revision's checklist,
 * common issues for this model in the current km band, and general tips.
 */
export function MaintenanceGuide({ catalog, km, nextDueKm }: { catalog: CatalogEntry; km: number; nextDueKm: number }) {
  const milestone = milestoneAt(catalog, nextDueKm);
  const watch = watchAround(catalog, km);
  const band = t('garage.guide.band', { from: Math.floor(km / 10000) * 10, to: Math.floor(km / 10000) * 10 + 10 });

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('garage.guide.title')}</h3>
      <p className="mb-4 text-xs text-slate-400 dark:text-slate-500">
        {t('garage.guide.intro', { km: fmtKm(km), band })}
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
            <ListChecks size={13} /> {t('garage.guide.revision', { km: fmtKm(nextDueKm) })}
          </p>
          <ul className="space-y-1.5 text-sm">
            {[...catalog.every, ...(milestone?.items ?? [])].map((item, i) => (
              <li key={item} className="garage-rise flex items-start gap-2 text-slate-700 dark:text-slate-200" style={{ animationDelay: `${i * 0.04}s` }}>
                <span className={`mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full ${i < catalog.every.length ? 'bg-slate-300 dark:bg-slate-600' : 'bg-blue-500'}`} />
                <span>
                  {item}
                  {i >= catalog.every.length && <span className="ml-1.5 text-[10px] font-semibold uppercase text-blue-600 dark:text-blue-400">{t('garage.guide.thisRevision')}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
            {t('garage.guide.next')} {catalog.milestones.filter((m) => m.km > nextDueKm).slice(0, 2).map((m) => `${fmtKm(m.km)} — ${m.items.join(', ').toLowerCase()}`).join(' · ')}
          </p>
        </section>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
            <ShieldAlert size={13} /> {t('garage.guide.typical')}
          </p>
          <ul className="space-y-2">
            {watch.map((w) => {
              const s = SEVERITY[w.severity];
              return (
                <li key={w.title} className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                  <div className="mb-1 flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                    <p className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{w.title}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.chip}`}>{t(s.label)}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{w.detail}</p>
                  <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                    {t('garage.guide.between', { from: fmtKm(w.fromKm), to: fmtKm(w.toKm) })}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="mt-5 rounded-xl bg-gradient-to-br from-violet-50 to-blue-50 p-4 dark:from-violet-400/10 dark:to-blue-400/5">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-violet-700 dark:text-violet-300">
          <Lightbulb size={13} /> {t('garage.guide.tips')}
        </p>
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          {catalog.tips.map((tip) => (
            <li key={tip}>• {tip}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
