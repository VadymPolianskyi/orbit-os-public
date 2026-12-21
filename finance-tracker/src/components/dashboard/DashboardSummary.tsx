import { formatBRL } from '../../utils/formatters';
import type { MonthlyEntry, MonthConfig } from '../../types';
import { plannedBoardEntries, restoBar, type MonthResto, type RestoBarParts } from '../../selectors/monthSelectors';
import { t } from '../../i18n';

interface Props {
  entries: MonthlyEntry[];
  config: MonthConfig | undefined;
  plannedSavingsTotal: number;
  paidSavingsTotal: number;
  resto: MonthResto;
  onEditSalary: () => void;
}

export function DashboardSummary({ entries, config, plannedSavingsTotal, paidSavingsTotal, resto, onEditSalary }: Props) {
  const plannedSalary = config?.plannedSalary ?? 0;
  const actualSalary = config?.actualSalary;
  const salaryReceived = actualSalary !== undefined;
  const receiptsCount = config?.receipts?.length ?? 0;
  // A receipt sum short of the plan is still "in progress" — flagging that
  // distinctly (instead of a flat "✓ recebido") is what makes it obvious you
  // can keep adding receipts as more of the salary comes in.
  const isPartialReceipt = salaryReceived && plannedSalary > 0 && actualSalary! < plannedSalary;

  // Plan./Real display totals — these intentionally stay "money physically
  // paid so far" (not a forecast), same convention as the Poupança card.
  const totalSpendingPlanned = resto.planned;
  const totalSpendingPaid = resto.paid;
  const boardEntries = plannedBoardEntries(entries);
  const paidCount = boardEntries.filter((e) => e.isPaid).length;
  const totalCount = boardEntries.length;

  // Two independent figures, always both visible — the planned forecast
  // (always uses the original plan, never swapped for actuals) and a
  // forward-looking "what's actually going to be left" (only meaningful once
  // salary is registered). Both come from monthResto() — the shared source
  // of truth also used by the Orçamento month view and year table — so
  // "Real" here already falls back to each unpaid item's planned estimate
  // instead of silently treating it as R$0 (which used to make Real Resto
  // look bigger than it really will be once everything planned is paid).
  const previstoResto = resto.projectedResto;
  const realResto = salaryReceived ? resto.realResto : null;
  // Only used to tint the card background — prefer the real figure once it exists.
  const currentResto = realResto ?? previstoResto;
  const bar = restoBar(resto);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Equation row */}
      {/* Phones: one block per row, so each label sits next to its amount instead of four squeezed columns. */}
      <div className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
        {/* Salário */}
        <div
          className="px-4 sm:px-5 py-3 sm:py-4 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors group"
          onClick={onEditSalary}
          title={t('dash.salaryTitle')}
        >
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-2">
            {t('dash.salary')}
          </div>
          {plannedSalary > 0 ? (
            <>
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.expected')}</span>
                  <span className="text-base font-bold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(plannedSalary)}</span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.received')}</span>
                  <span className={`text-base font-bold tabular-nums ${
                    isPartialReceipt ? 'text-amber-600 dark:text-amber-400' : salaryReceived ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                  }`}>
                    {salaryReceived ? formatBRL(actualSalary!) : '—'}
                  </span>
                </div>
              </div>
              <div className="text-xs mt-2">
                {isPartialReceipt ? (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    {t('dash.partial')}{receiptsCount > 1 ? ` · ${receiptsCount}x` : ''} · {t('dash.missing', { amount: formatBRL(plannedSalary - actualSalary!) })}{/* i18n-ignore */}
                  </span>
                ) : salaryReceived ? (
                  <span className="text-emerald-500 dark:text-emerald-400 font-medium">
                    ✓ {receiptsCount > 1 ? t('dash.receivedIn', { count: receiptsCount }) : t('dash.receivedDone')}
                  </span>
                ) : (
                  <span className="text-blue-500 dark:text-blue-400 font-medium group-hover:underline">{t('dash.addReceipt')}</span>
                )}
                {salaryReceived && plannedSalary > 0 && actualSalary! > plannedSalary && (
                  <span className="ml-1 text-emerald-400">(+{formatBRL(actualSalary! - plannedSalary)})</span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="text-base font-bold text-slate-300 dark:text-slate-600">—</div>
              <div className="text-xs text-blue-400 mt-0.5 group-hover:underline">{t('dash.setSalary')}</div>
            </>
          )}
        </div>

        {/* Gastos — stacked: planned on top, realized below */}
        <div className="px-4 sm:px-5 py-3 sm:py-4">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-2">{t('dash.spending')}</div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.planShort')}</span>
              <span className="text-base font-bold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(totalSpendingPlanned)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.real')}</span>
              <span className={`text-base font-bold tabular-nums ${totalSpendingPaid > 0 ? 'text-red-500 dark:text-red-400' : 'text-slate-300 dark:text-slate-600'}`}>
                {formatBRL(totalSpendingPaid)}
              </span>
            </div>
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('dash.paidCount', { paid: paidCount, total: totalCount })}</div>
          {totalCount > 0 && (
            <div className="mt-1.5 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-red-400 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.round((totalSpendingPaid / (totalSpendingPlanned || 1)) * 100))}%` }}
              />
            </div>
          )}
        </div>

        {/* Poupança — stacked: planned on top, actually-paid below */}
        <div className="px-4 sm:px-5 py-3 sm:py-4">
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-2">{t('dash.savings')}</div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.planShort')}</span>
              <span className="text-base font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                {plannedSavingsTotal > 0 ? formatBRL(plannedSavingsTotal) : '—'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.real')}</span>
              <span className={`text-base font-bold tabular-nums ${paidSavingsTotal > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'}`}>
                {formatBRL(paidSavingsTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Resto — forecast, real, and how much is already spent, with one bar of the month's money */}
        <div className={`px-4 sm:px-5 py-3 sm:py-4 ${
          currentResto >= 0
            ? realResto !== null ? 'bg-emerald-50/60 dark:bg-emerald-400/10' : 'bg-violet-50/60 dark:bg-violet-400/10'
            : 'bg-red-50/60 dark:bg-red-400/10'
        }`}>
          <div className="text-xs font-medium uppercase tracking-wide mb-2 text-slate-400 dark:text-slate-500">{t('dash.resto')}</div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.projected')}</span>
              <span className={`text-base font-bold tabular-nums ${previstoResto >= 0 ? 'text-violet-700 dark:text-violet-400' : 'text-red-600 dark:text-red-400'}`}>
                {previstoResto >= 0 ? '+' : ''}{formatBRL(previstoResto)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.real')}</span>
              <span className={`text-base font-bold tabular-nums ${
                realResto === null ? 'text-slate-300 dark:text-slate-600' : realResto >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}>
                {realResto === null ? '—' : <>{realResto >= 0 ? '+' : ''}{formatBRL(realResto)}</>}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{t('dash.alreadySpent')}</span>
              <span className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(bar.spent)}</span>
            </div>
          </div>
          {bar.total > 0 && <RestoBar bar={bar} />}
        </div>
      </div>
    </div>
  );
}

/**
 * The month's money (salary received + still expected) as one bar: already spent, already
 * saved, still to pay or save as planned, and what is left. Hover a part for its amount.
 */
function RestoBar({ bar }: { bar: RestoBarParts }) {
  const parts = [
    { key: 'spent', value: bar.spent, label: t('dash.alreadySpent'), cls: 'bg-red-400 dark:bg-red-500' },
    { key: 'saved', value: bar.saved, label: t('dash.alreadySaved'), cls: 'bg-blue-400 dark:bg-blue-500' },
    { key: 'due', value: bar.due, label: t('dash.stillDue'), cls: 'bg-slate-300 dark:bg-slate-600 bg-stripes' },
    { key: 'left', value: bar.left, label: t('dash.left'), cls: 'bg-emerald-400 dark:bg-emerald-500' },
  ].filter((p) => p.value > 0);
  const sum = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="mt-3">
      <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800" role="img"
        aria-label={parts.map((p) => `${p.label}: ${formatBRL(p.value)}`).join(', ')}>
        {parts.map((p) => (
          <div key={p.key} className={`h-full ${p.cls}`} style={{ width: `${(p.value / sum) * 100}%` }} title={`${p.label}: ${formatBRL(p.value)}`} />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400 dark:text-slate-500">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1" title={formatBRL(p.value)}>
            <span className={`w-2 h-2 rounded-sm ${p.cls}`} />{p.label}
          </span>
        ))}
      </div>
    </div>
  );
}
