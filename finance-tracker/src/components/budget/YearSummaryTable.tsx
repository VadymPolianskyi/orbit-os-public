import { useFinancialStore } from '../../store/financialStore';
import { useResolvedSavings } from '../../hooks/useResolvedSavings';
import { formatBRL, monthName } from '../../utils/formatters';
import { monthsInYear, getCurrentYearMonth } from '../../utils/dateUtils';
import { monthResto, plannedBoardEntries } from '../../selectors/monthSelectors';
import { t } from '../../i18n';
import { useCaixinhaFlow } from '../../hooks/useCaixinhaFlow';

interface Props {
  year: number;
  onMonthClick: (month: number) => void;
}

// Small inline "N/total paid" bar — replaces the plain "3/12" text with
// something glanceable at a row's height, no separate chart needed for it.
function PaidProgress({ paidCount, total }: { paidCount: number; total: number }) {
  if (total === 0) return <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>;
  const pct = Math.round((paidCount / total) * 100);
  const done = paidCount === total;
  return (
    <div className="flex items-center gap-1.5 justify-end">
      <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">{paidCount}/{total}</span>
      <div className="w-10 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-blue-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function YearSummaryTable({ year, onMonthClick }: Props) {
  const { getEntriesForMonth, getMonthConfig } = useFinancialStore();
  const resolvedSavings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();
  const { year: cy, month: cm } = getCurrentYearMonth();

  const rows = monthsInYear().map((month) => {
    const entries = getEntriesForMonth(year, month);
    const config = getMonthConfig(year, month);
    const savings = resolvedSavings.filter((s) => s.year === year && s.month === month);
    const r = monthResto(config, entries, savings, caixinhaFlow(year, month).net);

    const isCurrent = year === cy && month === cm;
    const isFuture = year > cy || (year === cy && month > cm);
    const boardEntries = plannedBoardEntries(entries);
    const paidCount = boardEntries.filter((e) => e.isPaid).length;

    return { month, ...r, isCurrent, isFuture, paidCount, total: boardEntries.length };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      plannedSalary: acc.plannedSalary + r.plannedSalary,
      actualSalary: acc.actualSalary + (r.actualSalary ?? 0),
      planned: acc.planned + r.planned,
      paid: acc.paid + r.paid,
      quickSpent: acc.quickSpent + r.quickSpent,
      plannedSavings: acc.plannedSavings + r.plannedSavings,
      projectedResto: acc.projectedResto + r.projectedResto,
    }),
    { plannedSalary: 0, actualSalary: 0, planned: 0, paid: 0, quickSpent: 0, plannedSavings: 0, projectedResto: 0 }
  );

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm mb-6">
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('budgetA.year.title', { year })}</h3>
        <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
          <span>{t('budgetA.year.salary')}: <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(totals.plannedSalary)}</span></span>
          <span>{t('budgetA.year.spending')}: <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(totals.planned)}</span></span>
          {totals.quickSpent > 0 && (
            <span>{t('budgetA.year.adhoc')}: <span className="font-semibold text-amber-500 dark:text-amber-400">{formatBRL(totals.quickSpent)}</span></span>
          )}
          <span>{t('budgetA.year.savings')}: <span className="font-semibold text-blue-600 dark:text-blue-400">{formatBRL(totals.plannedSavings)}</span></span>
          <span>{t('budgetA.year.restoTotal')}: <span className={`font-semibold ${totals.projectedResto >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>{formatBRL(totals.projectedResto)}</span></span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium w-16">{t('budgetA.year.month')}</th>
              <th className="hidden sm:table-cell text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('budgetA.year.salary')}</th>
              <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('budgetA.year.spending')}</th>
              <th className="hidden sm:table-cell text-right px-3 py-2.5 text-xs text-blue-400 font-medium">{t('budgetA.year.savings')}</th>
              <th className="text-right px-3 py-2.5 text-xs text-violet-400 font-semibold">{t('budgetA.year.resto')}</th>
              <th className="hidden sm:table-cell text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('budgetA.year.paid')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const {
                month, planned, paid, plannedSalary, actualSalary, plannedSavings,
                resto, isCurrent, isFuture, hasSalary, paidCount, total, quickSpent,
              } = r;
              const salaryDiffers = actualSalary !== undefined && actualSalary !== plannedSalary;
              const spendPct = planned > 0 ? Math.min(100, Math.round((paid / planned) * 100)) : 0;

              return (
                <tr
                  key={month}
                  onClick={() => onMonthClick(month)}
                  className={`border-b border-slate-50 dark:border-slate-800/60 cursor-pointer transition-colors ${isCurrent ? 'bg-blue-50/40 dark:bg-blue-400/10 hover:bg-blue-50 hover:dark:bg-blue-400/20' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className={`font-medium ${isCurrent ? 'text-blue-700 dark:text-blue-400' : 'text-slate-700 dark:text-slate-200'}`}>{monthName(month)}</span>
                      {isCurrent && <span className="w-1.5 h-1.5 bg-blue-500 rounded-full" />}
                    </div>
                  </td>

                  {/* Salário — real salary once registered (bold, green); previsto shown small only if it differs */}
                  <td className="hidden sm:table-cell px-3 py-2.5 text-right">
                    {hasSalary ? (
                      <div className="leading-tight">
                        <span className={actualSalary !== undefined ? 'text-emerald-600 dark:text-emerald-400 font-medium' : isFuture ? 'text-slate-400 dark:text-slate-500' : 'text-amber-500 dark:text-amber-400 text-xs'}>
                          {actualSalary !== undefined ? formatBRL(actualSalary) : isFuture ? formatBRL(plannedSalary) : t('budgetA.year.pending')}
                        </span>
                        {salaryDiffers && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">{t('budgetA.year.forecastShort')} {formatBRL(plannedSalary)}</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  {/* Gastos — paid amount primary + a mini progress bar toward the planned total */}
                  <td className="px-3 py-2.5 text-right">
                    {planned > 0 || quickSpent > 0 ? (
                      <div className="leading-tight">
                        {planned > 0 && (
                          <>
                            <span className="text-slate-700 dark:text-slate-200 font-medium">{paid > 0 ? formatBRL(paid) : formatBRL(planned)}</span>
                            {paid > 0 && paid !== planned && (
                              <div className="text-[11px] text-slate-400 dark:text-slate-500">{t('budgetA.row.of', { total: formatBRL(planned) })}</div>
                            )}
                          </>
                        )}
                        {quickSpent > 0 && (
                          <div className="text-[11px] text-amber-500 dark:text-amber-400">+ {formatBRL(quickSpent)} {t('budgetA.year.adhocOne')}</div>
                        )}
                        {planned > 0 && (
                          <div className="w-16 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden ml-auto mt-1">
                            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${spendPct}%` }} />
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="hidden sm:table-cell px-3 py-2.5 text-right">
                    {plannedSavings > 0
                      ? <span className="text-blue-600 dark:text-blue-400 font-medium">{formatBRL(plannedSavings)}</span>
                      : <span className="text-slate-300 dark:text-slate-600">—</span>
                    }
                  </td>

                  <td className="px-3 py-2.5 text-right">
                    {hasSalary ? (
                      <span className={`font-semibold ${resto >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}`}>
                        {resto >= 0 ? '+' : ''}{formatBRL(resto)}
                      </span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="hidden sm:table-cell px-3 py-2.5">
                    <PaidProgress paidCount={paidCount} total={total} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700">
              <td className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('budgetA.year.total')}</td>
              <td className="hidden sm:table-cell px-3 py-2.5 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400">{totals.actualSalary > 0 ? formatBRL(totals.actualSalary) : formatBRL(totals.plannedSalary)}</td>
              <td className="px-3 py-2.5 text-right text-xs font-semibold text-slate-700 dark:text-slate-200">{totals.paid > 0 ? formatBRL(totals.paid) : formatBRL(totals.planned)}</td>
              <td className="hidden sm:table-cell px-3 py-2.5 text-right text-xs font-semibold text-blue-600 dark:text-blue-400">{totals.plannedSavings > 0 ? formatBRL(totals.plannedSavings) : '—'}</td>
              <td className="px-3 py-2.5 text-right text-xs font-semibold">
                <span className={totals.projectedResto >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-red-500 dark:text-red-400'}>
                  {totals.projectedResto >= 0 ? '+' : ''}{formatBRL(totals.projectedResto)}
                </span>
              </td>
              <td className="hidden sm:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
