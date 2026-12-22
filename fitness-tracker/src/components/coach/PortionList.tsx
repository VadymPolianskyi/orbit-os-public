import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { CATEGORY_COLORS } from '../../data/foodCategories';
import type { PortionAdvice } from '../../utils/plateAdvice';
import { t } from '../../i18n';

const LOOK = {
  up: { icon: ArrowUp, cls: 'text-emerald-600 dark:text-emerald-400' },
  down: { icon: ArrowDown, cls: 'text-amber-600 dark:text-amber-400' },
  ok: { icon: Check, cls: 'text-slate-400 dark:text-slate-500' },
};

/** Each food group: grams a day now against the suggestion. */
export function PortionList({ portions }: { portions: PortionAdvice[] }) {
  const max = Math.max(1, ...portions.map((p) => Math.max(p.now, p.target)));
  return (
    <ul className="space-y-4 mt-4">
      {portions.map((p) => {
        const { icon: Icon, cls } = LOOK[p.change];
        const color = CATEGORY_COLORS[p.group];
        return (
          <li key={p.group}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">{t(`coach.group.${p.group}`)}</span>
              <span className={`flex items-center gap-1 font-medium tabular-nums whitespace-nowrap ${cls}`}>
                <Icon size={14} />
                {p.change === 'ok' ? t('coach.keep', { g: p.now }) : t('coach.fromTo', { now: p.now, target: p.target })}
              </span>
            </div>
            <div className="relative h-2 mt-1.5 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${(p.now / max) * 100}%`, backgroundColor: color }} />
              {p.change !== 'ok' && (
                <span className="absolute -top-1 w-0.5 h-4 rounded bg-slate-700 dark:bg-slate-200" style={{ left: `calc(${(p.target / max) * 100}% - 1px)` }} />
              )}
            </div>
            {p.change !== 'ok' && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t(`coach.why.${p.group}.${p.change}` as 'coach.why.carb.up')}</p>}
          </li>
        );
      })}
    </ul>
  );
}
