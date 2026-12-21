import { formatBRL } from '../../utils/formatters';
import type { MonthlyEntry, MonthConfig } from '../../types';
import { plannedBoardEntries, restoBar, type MonthResto, type RestoBarParts } from '../../selectors/monthSelectors';
import { t } from '../../i18n';
import { useFinancialStore } from '../../store/financialStore';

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

  const setMonthConfig = useFinancialStore((s) => s.setMonthConfig);
  const salaryComplete = !!config?.salaryComplete;
  const shortfall = salaryReceived && plannedSalary > 0 ? plannedSalary - actualSalary! : 0;
  const markComplete = (on: boolean) => (ev: React.MouseEvent) => {
    ev.stopPropagation();
    if (config) setMonthConfig(config.year, config.month, { salaryComplete: on || undefined });
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Each block: the actual figure big, the plan small and quiet under it. Before anything
          actual exists (planning the month), the plan is the big figure. */}
      <div className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
        {/* Salário */}
        <div
          className="px-4 sm:px-5 py-3 sm:py-4 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors group"
          onClick={onEditSalary}
          title={t('dash.salaryTitle')}
        >
          <Head>{t('dash.salary')}</Head>
          {plannedSalary > 0 || salaryReceived ? (
            <>
              {salaryReceived ? (
                <Figure
                  label={t('dash.received')}
                  value={formatBRL(actualSalary!)}
                  cls={isPartialReceipt && !salaryComplete ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}
                  sub={plannedSalary > 0 ? t('dash.ofExpected', { amount: formatBRL(plannedSalary) }) : undefined}
                />
              ) : (
                <Figure label={t('dash.expected')} value={formatBRL(plannedSalary)} cls="text-slate-700 dark:text-slate-200" />
              )}
              <div className="text-xs mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                {isPartialReceipt && !salaryComplete ? (
                  <>
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      {t('dash.partial')}{receiptsCount > 1 ? ` · ${receiptsCount}x` : ''} · {t('dash.missing', { amount: formatBRL(shortfall) })}{/* i18n-ignore */}
                    </span>
                    <button type="button" onClick={markComplete(true)} title={t('dash.markCompleteHint')}
                      className="rounded-md border border-emerald-300 dark:border-emerald-400/40 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 hover:dark:bg-emerald-400/10">
                      ✓ {t('dash.markComplete')}
                    </button>
                  </>
                ) : salaryReceived ? (
                  <>
                    <span className="text-emerald-500 dark:text-emerald-400 font-medium">
                      ✓ {receiptsCount > 1 ? t('dash.receivedIn', { count: receiptsCount }) : t('dash.receivedDone')}
                    </span>
                    {shortfall > 0 && <span className="text-slate-400 dark:text-slate-500">{t('dash.lessThanExpected', { amount: formatBRL(shortfall) })}</span>}
                    {shortfall < 0 && <span className="text-emerald-400">(+{formatBRL(-shortfall)})</span>}
                    {salaryComplete && (
                      <button type="button" onClick={markComplete(false)} className="text-slate-400 dark:text-slate-500 hover:underline">{t('dash.undoComplete')}</button>
                    )}
                  </>
                ) : (
                  <span className="text-blue-500 dark:text-blue-400 font-medium group-hover:underline">{t('dash.addReceipt')}</span>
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

        {/* Gastos */}
        <div className="px-4 sm:px-5 py-3 sm:py-4">
          <Head>{t('dash.spending')}</Head>
          {totalSpendingPaid > 0 ? (
            <Figure label={t('dash.paidSoFar')} value={formatBRL(totalSpendingPaid)} cls="text-red-500 dark:text-red-400"
              sub={t('dash.ofPlanned', { amount: formatBRL(totalSpendingPlanned) })} />
          ) : (
            <Figure label={t('dash.planned')} value={formatBRL(totalSpendingPlanned)} cls="text-slate-700 dark:text-slate-200" />
          )}
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('dash.paidCount', { paid: paidCount, total: totalCount })}</div>
          {totalCount > 0 && (
            <div className="mt-1.5 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-red-400 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.round((totalSpendingPaid / (totalSpendingPlanned || 1)) * 100))}%` }} />
            </div>
          )}
        </div>

        {/* Poupança */}
        <div className="px-4 sm:px-5 py-3 sm:py-4">
          <Head>{t('dash.savings')}</Head>
          {paidSavingsTotal > 0 ? (
            <Figure label={t('dash.savedSoFar')} value={formatBRL(paidSavingsTotal)} cls="text-blue-600 dark:text-blue-400"
              sub={plannedSavingsTotal > 0 ? t('dash.ofPlanned', { amount: formatBRL(plannedSavingsTotal) }) : undefined} />
          ) : (
            <Figure label={t('dash.planned')} value={plannedSavingsTotal > 0 ? formatBRL(plannedSavingsTotal) : '—'} cls="text-slate-700 dark:text-slate-200" />
          )}
          {plannedSavingsTotal > 0 && (
            <div className="mt-3 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-blue-400 rounded-full" style={{ width: `${Math.min(100, Math.round((paidSavingsTotal / plannedSavingsTotal) * 100))}%` }} />
            </div>
          )}
        </div>

        {/* Resto */}
        <div className={`px-4 sm:px-5 py-3 sm:py-4 ${
          currentResto >= 0
            ? realResto !== null ? 'bg-emerald-50/60 dark:bg-emerald-400/10' : 'bg-violet-50/60 dark:bg-violet-400/10'
            : 'bg-red-50/60 dark:bg-red-400/10'
        }`}>
          <Head>{t('dash.resto')}</Head>
          {realResto !== null ? (
            <Figure label={t('dash.willBeLeft')} value={`${realResto >= 0 ? '+' : ''}${formatBRL(realResto)}`}
              cls={realResto >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}
              sub={t('dash.projectedWas', { amount: `${previstoResto >= 0 ? '+' : ''}${formatBRL(previstoResto)}` })} />
          ) : (
            <Figure label={t('dash.projected')} value={`${previstoResto >= 0 ? '+' : ''}${formatBRL(previstoResto)}`}
              cls={previstoResto >= 0 ? 'text-violet-700 dark:text-violet-400' : 'text-red-600 dark:text-red-400'} />
          )}
          {bar.total > 0 && <RestoBar bar={bar} />}
        </div>
      </div>
    </div>
  );
}

function Head({ children }: { children: React.ReactNode }) {
  return <div className="text-xs text-slate-400 dark:text-slate-500 font-medium uppercase tracking-wide mb-1.5">{children}</div>;
}

/** The block's main figure; `sub` is the plan it is measured against, deliberately quiet. */
function Figure({ label, value, cls, sub }: { label: string; value: string; cls: string; sub?: string }) {
  return (
    <div>
      <div className="text-[11px] text-slate-400 dark:text-slate-500">{label}</div>
      <div className={`text-2xl font-bold tabular-nums leading-tight ${cls}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">{sub}</div>}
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
