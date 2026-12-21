import type { AvulsoBudget } from '../../selectors/monthSelectors';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

/**
 * Gastos avulsos: how much the month left for one-offs, how much went on them, and — once
 * the month is over — how much of the rest nobody logged ("Não rastreado").
 */
export function AvulsoBudgetStrip({ b, monthLabel }: { b: AvulsoBudget; monthLabel: string }) {
  const over = b.left < 0;
  const base = Math.max(b.available, b.spent, 1);
  const pct = (v: number) => `${Math.max(0, (v / base) * 100)}%`;
  const restLabel = b.monthOver ? null : t('bspend.budget.stillFree');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm mb-5">
      <div className="text-xs text-slate-400 dark:text-slate-500 mb-3">{t('bspend.budget.title', { month: monthLabel })}</div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <Fig label={t('bspend.budget.available')} value={formatBRL(b.available)} hint={t('bspend.budget.availableHint')} cls="text-slate-800 dark:text-slate-100" />
        <Fig label={t('bspend.budget.spent')} value={formatBRL(b.spent)} hint={t('bspend.budget.spentHint')} cls="text-amber-600 dark:text-amber-400" />
        {over ? (
          <Fig label={t('bspend.budget.overLabel')} value={formatBRL(-b.left)} hint={t('bspend.budget.overHint')} cls="text-red-600 dark:text-red-400" />
        ) : b.monthOver ? (
          <Fig
            label={t('bspend.budget.untracked')}
            value={formatBRL(b.untracked)}
            hint={b.kept > 0 ? t('bspend.budget.keptHint', { amount: formatBRL(b.kept) }) : t('bspend.budget.untrackedHint')}
            cls="text-slate-600 dark:text-slate-300"
          />
        ) : (
          <Fig label={restLabel!} value={formatBRL(b.left)} hint={t('bspend.budget.stillFreeHint')} cls="text-emerald-600 dark:text-emerald-400" />
        )}
      </div>
      <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800" aria-hidden>
        <div className={over ? 'bg-red-400' : 'bg-amber-400'} style={{ width: pct(b.spent) }} />
        {!over && b.monthOver && <div className="bg-slate-400 dark:bg-slate-500" style={{ width: pct(b.untracked) }} />}
        {!over && b.monthOver && <div className="bg-emerald-400" style={{ width: pct(b.kept) }} />}
        {!over && !b.monthOver && <div className="bg-emerald-400/60" style={{ width: pct(b.left) }} />}
      </div>
    </div>
  );
}

function Fig({ label, value, hint, cls }: { label: string; value: string; hint: string; cls: string }) {
  return (
    <div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${cls}`}>{value}</div>
      <div className="text-xs text-slate-400 dark:text-slate-500">{hint}</div>
    </div>
  );
}
