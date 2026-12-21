import { PiggyBank } from 'lucide-react';
import { useSavingsStore } from '../../store/savingsStore';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import { walletMonthActual } from '../../selectors/goalProgressSelectors';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

interface Props {
  year: number;
  month: number;
}

export function SavingsProgress({ year, month }: Props) {
  const { goals, getSavingsForMonth } = useSavingsStore();
  const syncedMonths = useInvestmentSavingsStore((s) => s.months);
  const monthlySavings = getSavingsForMonth(year, month);
  const synced = syncedMonths[`${year}-${String(month).padStart(2, '0')}`];

  // Same reading as the Poupança grid (walletMonthActual): the Investment sync
  // for a connected wallet, otherwise the movement log. Reading `actualAmount`
  // alone missed everything that arrived through the sync.
  const goalData = goals.map((g) => {
    const entry = monthlySavings.find((s) => s.goalId === g.id);
    const planned = entry?.plannedAmount ?? 0;
    const saved = walletMonthActual(g, entry, synced).realized;
    return { goal: g, planned, saved };
  }).filter(({ planned, saved }) => planned > 0 || saved !== null);

  if (goalData.length === 0) return null;

  const totalPlanned = goalData.reduce((s, { planned }) => s + planned, 0);
  const totalSaved = goalData.reduce((s, { saved }) => s + (saved ?? 0), 0);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <PiggyBank size={17} className="text-slate-500 dark:text-slate-400" />
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('dash.savingsThisMonth')}</h2>
        </div>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {formatBRL(totalSaved)} / {formatBRL(totalPlanned)}
        </span>
      </div>

      <div className="p-5 space-y-3">
        {goalData.map(({ goal, planned, saved: realized }) => {
          const saved = realized ?? 0;
          const pct = planned > 0 ? Math.max(0, Math.min(100, Math.round((saved / planned) * 100))) : saved > 0 ? 100 : 0;
          return (
            <div key={goal.id}>
              <div className="flex justify-between text-sm mb-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-200">{goal.name}</span>
                <span className={saved < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}>{formatBRL(saved)} / {formatBRL(planned)}</span>
              </div>
              <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: goal.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
