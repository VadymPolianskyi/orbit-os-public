import { useState } from 'react';
import { Plus, Trash2, RefreshCw } from 'lucide-react';
import { IncomeSyncModal } from '../components/income/IncomeSyncModal';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts';
import { useIncomeStore } from '../store/incomeStore';
import { useTransactionStore } from '../store/transactionStore';
import { monthlyInvestedByClass } from '../selectors/portfolioSelectors';
import { MonthlyInvestedChart } from '../components/dashboard/MonthlyInvestedChart';
import { ALL_CLASSES } from '../utils/classColors';
import { formatUSD } from '../utils/formatters';
import { useTheme } from '../hooks/useTheme';
import { ChartTooltip } from '../components/shared/ChartTooltip';
import { t } from '../i18n';

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function IncomePage() {
  const { records, addRecord, removeRecord } = useIncomeStore();
  const transactions = useTransactionStore((s) => s.transactions);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  // #94a3b8 (slate-400) reads fine on a white card but is too dim against the
  // dark-mode card background — axis labels need their own lighter shade there.
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';

  const [showForm, setShowForm] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [month, setMonth] = useState(today);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  function handleAdd() {
    const amountUSD = parseFloat(amount.replace(',', '.'));
    if (!month || isNaN(amountUSD) || amountUSD <= 0) return;
    addRecord({ month, amountUSD, note: note.trim() || undefined });
    setAmount('');
    setNote('');
    setShowForm(false);
  }

  // Monthly invested by month (all classes combined)
  const invested = monthlyInvestedByClass(transactions);
  const investedByMonth = new Map(
    invested.map((row) => [
      row.month,
      ALL_CLASSES.reduce((s, cls) => s + (row[cls] ?? 0), 0),
    ])
  );

  // Build chart data: for each income month, compute invested & rate
  // One point per month: several records in the same month (salary + bonus, or
  // a manual entry next to a synced one) are summed, not drawn as two bars
  // that each compare the whole month's investments to part of its income.
  const sorted = [...records].sort((a, b) => a.month.localeCompare(b.month));
  const incomeByMonth = new Map<string, number>();
  for (const r of records) incomeByMonth.set(r.month, (incomeByMonth.get(r.month) ?? 0) + r.amountUSD);
  const chartData = [...incomeByMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, income]) => {
      const inv = investedByMonth.get(month) ?? 0;
      const rate = income > 0 ? (inv / income) * 100 : 0;
      return { month, income, invested: inv, rate };
    });

  const avgRate =
    chartData.length > 0
      ? chartData.reduce((s, d) => s + d.rate, 0) / chartData.length
      : 0;

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('income.title')}</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSync(true)}
            className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw size={14} /> {t('income.sync')}
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 transition-colors"
          >
            <Plus size={15} /> {t('income.log')}
          </button>
        </div>
      </div>

      {records.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-12 text-center">
          <div className="text-4xl mb-3">💰</div>
          <h2 className="text-base font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('income.emptyTitle')}</h2>
          <p className="text-sm text-slate-400 dark:text-slate-500">{t('income.emptyDesc')}</p>
        </div>
      ) : (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('income.totalLogged')}</div>
              <div className="text-lg font-bold text-slate-800 dark:text-slate-100">
                {formatUSD(records.reduce((s, r) => s + r.amountUSD, 0))}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('income.avgRate')}</div>
              <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {avgRate.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('income.monthsTracked')}</div>
              <div className="text-lg font-bold text-slate-800 dark:text-slate-100">{records.length}</div>
            </div>
          </div>

          {/* Investment rate chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('income.rateChart')}</h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
              {t('income.rateChartDesc')}
            </p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <YAxis
                  tickFormatter={(v) => `${v.toFixed(0)}%`}
                  tick={{ fontSize: 11, fill: tickColor }}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      format={(v, name) =>
                        name === 'rate' ? [`${v.toFixed(1)}%`, t('income.rate')] : [formatUSD(v), name === 'income' ? t('income.income') : t('income.invested')]
                      }
                    />
                  }
                />
                <ReferenceLine y={avgRate} stroke="#10b981" strokeDasharray="4 3" label={{ value: t('income.avg', { value: `${avgRate.toFixed(1)}%` }), fill: '#10b981', fontSize: 10, position: 'insideTopRight' }} />
                <Bar dataKey="rate" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {chartData.map((d) => (
                    <Cell key={d.month} fill={d.rate >= avgRate ? '#10b981' : '#f59e0b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Income vs Invested chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{t('income.vsInvested')}</h2>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <YAxis
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                  tick={{ fontSize: 11, fill: tickColor }}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                />
                <Tooltip content={<ChartTooltip format={(v, name) => [formatUSD(v), name === 'income' ? t('income.income') : t('income.invested')]} />} />
                <Bar dataKey="income" fill="#e2e8f0" name="income" isAnimationActive={false} radius={[3, 3, 0, 0]} />
                <Bar dataKey="invested" fill="#10b981" name="invested" isAnimationActive={false} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Invested by asset class — where the money went, not just how much */}
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('income.byClass')}</h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
              {t('income.byClassDesc')}
            </p>
            <MonthlyInvestedChart data={invested} />
          </div>
        </>
      )}

      {/* Income log table */}
      {records.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('income.logTitle')}</h2>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.month')}</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.income')}</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.invested')}</th>
                <th className="text-right px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.rate')}</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.note')}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const inv = investedByMonth.get(r.month) ?? 0;
                const rate = r.amountUSD > 0 ? (inv / r.amountUSD) * 100 : 0;
                return (
                  <tr key={r.id} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                    <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">{r.month}</td>
                    <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-200">{formatUSD(r.amountUSD)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-500 dark:text-slate-400">{formatUSD(inv)}</td>
                    <td className={`px-4 py-2.5 text-right font-medium ${rate >= 20 ? 'text-emerald-600 dark:text-emerald-400' : rate >= 10 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
                      {rate.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-slate-400 dark:text-slate-500 text-xs">{r.note ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => {
                          if (confirm(t('income.confirmDelete', { amount: formatUSD(r.amountUSD), month: r.month }))) removeRecord(r.id);
                        }}
                        aria-label={t('income.deleteLabel')}
                        className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-400 dark:hover:text-red-500 transition-colors rounded"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Sync income modal */}
      {showSync && <IncomeSyncModal onClose={() => setShowSync(false)} />}

      {/* Add income modal */}
      {showForm && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
          onClick={() => setShowForm(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-80 max-w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 mb-4">{t('income.log')}</h2>

            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('income.col.month')}</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 mb-3 outline-none focus:ring-2 focus:ring-emerald-500/40"
            />

            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('income.amountUsd')}</label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={t('income.amountPlaceholder')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 mb-3 outline-none focus:ring-2 focus:ring-emerald-500/40"
            />

            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('income.noteOptional')}</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('income.notePlaceholder')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 mb-5 outline-none focus:ring-2 focus:ring-emerald-500/40"
            />

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleAdd}
                disabled={!amount || !month}
                className="px-4 py-1.5 text-sm font-medium bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-40 transition-colors"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
