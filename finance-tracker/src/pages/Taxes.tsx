import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Target } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { EntryForm } from '../components/budget/EntryForm';
import {
  TAX_TYPES,
  yearlyTaxSummary,
  taxPredictionAccuracy,
  meanPredictionError,
  type TaxAmount,
  type PredictionAccuracy,
} from '../selectors/taxSelectors';
import { entryNameTrend } from '../selectors/entryTrendSelectors';
import { normalizeName } from '../utils/normalizeName';
import { formatBRL, monthName, monthNameFull } from '../utils/formatters';
import { getCurrentYearMonth, yearRange } from '../utils/dateUtils';
import { t } from '../i18n';
import { lazyModal } from '../shell/lazyChart';

const TrendModal = lazyModal(() => import('../components/budget/TrendModal'), 'TrendModal');

const TAX_TYPE = TAX_TYPES[0]; // "Receita Federal" — the only tracked/predicted tax

// Paid (real) vs. predicted amounts get a distinct background so the two are
// easy to tell apart at a glance, not just a small icon easy to miss.
function amountCellClasses(a: TaxAmount | undefined): string {
  if (!a) return '';
  return a.isPaid
    ? 'bg-emerald-50 dark:bg-emerald-400/10'
    : 'bg-amber-50 dark:bg-amber-400/10';
}

function formatError(error: number): string {
  const pct = Math.abs(error * 100).toFixed(1);
  if (pct === '0.0') return '0.0%';
  return `${error > 0 ? '+' : '−'}${pct}%`;
}

// Within 1% is as good as a forecast of a progressive tax gets; past 3% is
// worth noticing.
function errorTone(error: number): string {
  const abs = Math.abs(error);
  if (abs <= 0.01) return 'text-emerald-600 dark:text-emerald-400';
  if (abs <= 0.03) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

function accuracyTitle(a: PredictionAccuracy, paid: number): string {
  const lines = [
    t('btax.prediction', { amount: formatBRL(a.predicted), err: formatError(a.error) }),
    t('btax.paidLine', { amount: formatBRL(paid) }),
  ];
  if (a.recordedPrediction !== undefined && a.recordedPrediction !== a.predicted) {
    lines.push(
      t('btax.shownBefore', { amount: formatBRL(a.recordedPrediction), err: formatError((a.recordedPrediction - paid) / paid) })
    );
  }
  return lines.join('\n');
}

export function Taxes() {
  const { year: cy } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);
  const [showTrend, setShowTrend] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const years = yearRange(2024);

  const { entries, monthConfigs, generateTaxEntries, updateEntry } = useFinancialStore();
  const { categories } = useCategoryStore();

  const impostosCategory = categories.find((c) => normalizeName(c.name) === normalizeName('Impostos'));

  // Make sure every month of the viewed year has an up-to-date prediction, even
  // if the user hasn't opened that month in Orçamento yet — including January of
  // the following year, since December's row here needs the entry paid the month
  // after (see paymentMonthFor in taxSelectors.ts).
  //
  // Depends on `entries`/`monthConfigs`, not just `year`: paying a guia or
  // correcting a month's income moves the rolling rate, and the whole point is
  // that the months after it re-forecast on the spot instead of keeping a number
  // from whenever they were first generated. generateTaxEntries() only writes
  // when an amount actually changes, so this settles after one extra pass rather
  // than looping.
  useEffect(() => {
    if (!impostosCategory) return;
    for (let month = 1; month <= 12; month++) generateTaxEntries(year, month);
    generateTaxEntries(year + 1, 1);
  }, [year, impostosCategory, generateTaxEntries, entries, monthConfigs]);

  if (!impostosCategory) {
    return (
      <div>
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-8 text-center text-slate-400 dark:text-slate-500">
          {t('btax.noCategory')}
        </div>
      </div>
    );
  }

  const rows = yearlyTaxSummary(entries, monthConfigs, impostosCategory.id, year);
  const editingEntry = editingEntryId ? entries.find((e) => e.id === editingEntryId) : undefined;

  const totalPaid = rows.reduce((s, r) => s + (r.amounts[TAX_TYPE]?.isPaid ? r.amounts[TAX_TYPE]!.amount : 0), 0);
  const totalPredicted = rows.reduce(
    (s, r) => s + (r.amounts[TAX_TYPE] && !r.amounts[TAX_TYPE]!.isPaid ? r.amounts[TAX_TYPE]!.amount : 0),
    0
  );
  // Across every year, not just the one on screen — the model learns from all of it.
  const accuracy = taxPredictionAccuracy(entries, monthConfigs, impostosCategory.id, TAX_TYPE);
  const recentError = meanPredictionError(accuracy.values());
  const monthsWithIncome = rows.filter((r) => r.income > 0);
  const avgRate = monthsWithIncome.length > 0
    ? monthsWithIncome.reduce((s, r) => s + r.rate, 0) / monthsWithIncome.length
    : 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('btax.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
            {t('btax.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setYear((y) => Math.max(years[0], y - 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 hover:shadow-sm border border-transparent hover:border-slate-200 hover:dark:border-slate-700 rounded-xl transition-all">
            <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={() => setYear((y) => Math.min(years[years.length - 1], y + 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 hover:shadow-sm border border-transparent hover:border-slate-200 hover:dark:border-slate-700 rounded-xl transition-all">
            <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('btax.paidIn', { year })}</div>
          <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatBRL(totalPaid)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('btax.forecastLeft')}</div>
          <div className="text-lg font-bold text-amber-600 dark:text-amber-400">{formatBRL(totalPredicted)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('btax.avgRate')}</div>
          <div className="text-lg font-bold text-slate-700 dark:text-slate-200">{(avgRate * 100).toFixed(1)}%</div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mb-2 px-1 flex-wrap">
        <button onClick={() => setShowTrend(true)} className="hover:underline decoration-dotted font-medium text-slate-700 dark:text-slate-200">
          {t('btax.trend', { type: TAX_TYPE })}
        </button>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />{t('btax.paid')}</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />{t('btax.forecast')}</span>
        {recentError !== null && (
          <span
            className={`flex items-center gap-1 ${errorTone(recentError)}`}
            title={t('btax.errorTitle')}
          >
            <Target size={12} />
            {t('btax.errorAvg', { pct: (recentError * 100).toFixed(1) })}
          </span>
        )}
        <span className="ml-auto">{t('btax.clickToEdit')}</span>
      </div>

      {/* Monthly table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-x-auto shadow-sm">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('btax.month')}</th>
              <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('btax.income')}</th>
              <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{TAX_TYPE}</th>
              <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('btax.accountant')}</th>
              <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{t('btax.pctIncome')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const tax = r.amounts[TAX_TYPE];
              return (
                <tr key={r.month} className="border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50/60 hover:dark:bg-slate-800/60 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">{monthNameFull(r.month)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                    {r.income > 0 ? formatBRL(r.income) : <span className="text-slate-200 dark:text-slate-700">—</span>}
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    {tax ? (
                      <button
                        onClick={() => setEditingEntryId(tax.entryId)}
                        title={
                          tax.accuracy
                            ? accuracyTitle(tax.accuracy, tax.amount)
                            : t('btax.paidInMonth', { month: `${monthName(tax.paidMonth)}${tax.paidYear !== r.year ? `/${tax.paidYear}` : ''}` })
                        }
                        className={`w-full px-2.5 py-1.5 rounded-lg font-medium transition-colors hover:opacity-75 ${amountCellClasses(tax)} ${
                          tax.isPaid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        <div>{formatBRL(tax.amount)}</div>
                        <div className="text-[10px] font-normal opacity-70">
                          {t('btax.paidInMonthLower', { month: `${monthName(tax.paidMonth)}${tax.paidYear !== r.year ? `/${tax.paidYear}` : ''}` })}
                          {tax.accuracy && (
                            <span className={`ml-1.5 inline-flex items-center gap-0.5 ${errorTone(tax.accuracy.error)}`}>
                              <Target size={9} />
                              {formatError(tax.accuracy.error)}
                            </span>
                          )}
                        </div>
                      </button>
                    ) : (
                      <span className="text-slate-200 dark:text-slate-700 px-2.5">—</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    {r.contador ? (
                      <button
                        onClick={() => setEditingEntryId(r.contador!.entryId)}
                        className={`w-full px-2.5 py-1.5 rounded-lg font-medium transition-colors hover:opacity-75 ${amountCellClasses(r.contador)} ${
                          r.contador.isPaid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {formatBRL(r.contador.amount)}
                      </button>
                    ) : (
                      <span className="text-slate-200 dark:text-slate-700 px-2.5">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-500 dark:text-slate-400">
                    {r.income > 0 ? `${(r.rate * 100).toFixed(1)}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-400 dark:text-slate-500 mt-3 px-1">
        {t('btax.help1', { type: TAX_TYPE })}
        <Target size={10} className="inline" />
        {t('btax.help2')}
      </p>

      {showTrend && (
        <TrendModal
          title={TAX_TYPE}
          icon={impostosCategory.icon}
          points={entryNameTrend(entries, TAX_TYPE, impostosCategory.id)}
          onClose={() => setShowTrend(false)}
        />
      )}

      {editingEntry && (
        <EntryForm
          year={editingEntry.year}
          month={editingEntry.month}
          entry={editingEntry}
          onSave={(data) => updateEntry(editingEntry.id, data)}
          onClose={() => setEditingEntryId(null)}
        />
      )}
    </div>
  );
}
