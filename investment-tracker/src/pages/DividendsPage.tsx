import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useTransactionStore, linkedRowsNote } from '../store/transactionStore';
import { useAssetStore } from '../store/assetStore';
import { useWalletStore } from '../store/walletStore';
import { useLiveValuationStore } from '../store/liveValuationStore';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { DistributionPieChart } from '../components/dashboard/DistributionPieChart';
import { EmptyState } from '../components/shared/EmptyState';
import { CategoryLegend, IncomeMonthlyChart, IncomeYearBars, SeasonalityGrid, ShareBars } from '../components/passiveIncome/IncomeCharts';
import {
  CATEGORY_COLORS,
  INCOME_CATEGORIES,
  INCOME_KINDS,
  incomeByCategory,
  incomeByMonth,
  incomeBySource,
  incomeByWallet,
  incomeByYear,
  incomeEvents,
  incomeSeasonality,
  incomeSummary,
  type IncomeCategory,
  type IncomeEvent,
  type IncomeKind,
} from '../selectors/passiveIncome';
import { sortByEntryDesc } from '../selectors/transactionSelectors';
import { STABLECOINS } from '../hooks/useCryptoPrices';
import { readCachedPriceMap } from '../utils/priceCache';
import { walletColor } from '../utils/walletColors';
import { formatPercent, formatQuantity, formatUSD } from '../utils/formatters';
import { formatDateShort, getTodayISO } from '../utils/dateUtils';
import type { Transaction } from '../types';
import { t as tr } from '../i18n';
import { txTypeLabel } from '../utils/labels';

const KIND_LABEL: Record<IncomeKind, string> = {
  get Dividend() { return tr('b-dividends.kind.Dividend'); },
  get Interest() { return tr('b-dividends.kind.Interest'); },
  get Staking() { return tr('b-dividends.kind.Staking'); },
};
const KIND_BADGE: Record<IncomeKind, string> = {
  Dividend: 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300',
  Interest: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  Staking: 'bg-pink-50 text-pink-700 dark:bg-pink-500/10 dark:text-pink-300',
};
const SOURCES_PAGE = 15;
const PAYMENTS_PAGE = 50;

const card = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl';

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: ReactNode; tone?: 'good' }) {
  return (
    <div className={`${card} p-4 min-w-0`}>
      <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{hint}</div>}
    </div>
  );
}

function Change({ now, before, label }: { now: number; before: number; label: string }) {
  if (before <= 0) return <>{label}: —</>;
  const pct = (now / before - 1) * 100;
  return (
    <>
      <span className={pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
        {pct >= 0 ? '+' : '−'}
        {Math.abs(pct).toFixed(0)}%
      </span>{' '}
      {label}
    </>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
        active ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

/** USD worth today of coins received as staking rewards, from the last known prices. Null when unpriced. */
function worthNow(units: number, symbol: string, prices: Record<string, number>): number | null {
  if (STABLECOINS.has(symbol)) return units;
  const p = prices[symbol];
  return p && p > 0 ? units * p : null;
}

export function DividendsPage() {
  const { transactions, addTransaction, updateTransaction, deleteTransactionWithLinked } = useTransactionStore();
  const { assets } = useAssetStore();
  const { wallets } = useWalletStore();
  const portfolio = useLiveValuationStore((s) => s.live);
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();
  const [kind, setKind] = useState<IncomeKind | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [sourceCount, setSourceCount] = useState(SOURCES_PAGE);
  const [paymentCount, setPaymentCount] = useState(PAYMENTS_PAGE);

  const today = getTodayISO();
  const walletName = (id: string) => wallets.find((w) => w.id === id)?.name ?? '—';
  const prices = readCachedPriceMap('crypto');

  const all = incomeEvents(transactions, assets, walletName);
  const years = [...new Set(all.map((e) => e.date.slice(0, 4)))].sort().reverse();
  const byKind = kind ? all.filter((e) => e.kind === kind) : all;
  const scoped = year ? byKind.filter((e) => e.date.startsWith(year)) : byKind;

  const summary = incomeSummary(byKind, today);
  const scopedTotal = scoped.reduce((s, e) => s + e.valueUSD, 0);
  const months = incomeByMonth(byKind, today.slice(0, 7)).filter((m) => !year || m.month.startsWith(year));
  const yearRows = incomeByYear(byKind, today);
  const categories = incomeByCategory(scoped);
  const walletsSplit = incomeByWallet(scoped, walletName);
  const sources = incomeBySource(scoped, today);
  const grid = incomeSeasonality(byKind);
  const presentCategories = INCOME_CATEGORIES.filter((c) => byKind.some((e) => e.category === c));
  const yieldPct = portfolio && portfolio.totalValue > 0 ? summary.ttm / portfolio.totalValue : null;

  // Staking rewards are paid in the coin: what they were worth on the day vs. what they're worth now.
  const staking = scoped.filter((e) => e.kind === 'Staking');
  const stakingReceived = staking.reduce((s, e) => s + e.valueUSD, 0);
  const stakingBySymbol = new Map<string, number>();
  for (const e of staking) stakingBySymbol.set(e.unitSymbol, (stakingBySymbol.get(e.unitSymbol) ?? 0) + e.units);
  let stakingNow = 0;
  let stakingUnpriced = 0;
  for (const [sym, units] of stakingBySymbol) {
    const v = worthNow(units, sym, prices);
    if (v === null) stakingUnpriced += 1;
    else stakingNow += v;
  }
  const stakingUnvalued = staking.filter((e) => e.unvalued).length;

  // Newest first, same-day entries in reverse entry order (store order is entry order).
  const eventById = new Map(scoped.map((e) => [e.id, e]));
  const payments: IncomeEvent[] = sortByEntryDesc(transactions.filter((t) => eventById.has(t.id))).map((t) => eventById.get(t.id)!);

  function handleDelete(t: Transaction) {
    if (!confirm(tr('b-dividends.delQ', { type: txTypeLabel(t.transactionType).toLowerCase(), amount: formatUSD(t.amount * t.rate), linked: linkedRowsNote(t.id) }))) return;
    deleteTransactionWithLinked(t.id);
  }

  const scopeLabel = `${kind ? KIND_LABEL[kind] : tr('b-dividends.allIncome')}${year ? ` · ${year}` : ''}`;

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{tr('b-dividends.title')}</h1>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5">{tr('b-dividends.subtitle')}</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 transition-colors"
        >
          <Plus size={15} /> {tr('b-dividends.newDiv')}
        </button>
      </div>

      {all.length === 0 ? (
        <div className={card}>
          <EmptyState
            icon="💰"
            title={tr('b-dividends.empty')}
            description={tr('b-dividends.emptyDesc')}
          />
        </div>
      ) : (
        <>
          {/* Filters apply to the whole page; the year bars and the month grid keep every year for comparison. */}
          <div className="flex items-center gap-3 flex-wrap mb-5">
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              <Chip active={kind === null} onClick={() => setKind(null)}>
                {tr('b-dividends.allIncome')}
              </Chip>
              {INCOME_KINDS.map((k) => (
                <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
                  {KIND_LABEL[k]}
                </Chip>
              ))}
            </div>
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              <Chip active={year === null} onClick={() => setYear(null)}>
                {tr('b-dividends.allYears')}
              </Chip>
              {years.map((y) => (
                <Chip key={y} active={year === y} onClick={() => setYear(y)}>
                  {y}
                </Chip>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
            <Kpi label={year ? tr('b-dividends.receivedIn', { year }) : tr('b-dividends.receivedAll')} value={formatUSD(scopedTotal)} hint={tr('b-dividends.paySrc', { payments: scoped.length, sources: new Set(scoped.map((e) => e.sourceKey)).size })} />
            <Kpi label={tr('b-dividends.ttm')} value={formatUSD(summary.ttm)} tone="good" hint={<Change now={summary.ttm} before={summary.prevTtm} label={tr('b-dividends.vsPrev')} />} />
            <Kpi label={tr('b-dividends.avg')} value={formatUSD(summary.ttmMonthlyAvg)} hint={tr('b-dividends.overTtm')} />
            <Kpi label={tr('b-dividends.soFar', { year: today.slice(0, 4) })} value={formatUSD(summary.ytd)} hint={<Change now={summary.ytd} before={summary.ytdLastYear} label={tr('b-dividends.vsSame', { year: Number(today.slice(0, 4)) - 1 })} />} />
            <Kpi
              label={tr('b-dividends.yield')}
              value={yieldPct !== null ? formatPercent(yieldPct, 2) : '—'}
              hint={portfolio ? tr('b-dividends.yieldHint', { value: formatUSD(portfolio.totalValue) }) : tr('b-dividends.yieldNone')}
            />
          </div>

          <div className={`${card} p-4 mb-5`}>
            <div className="flex items-baseline justify-between gap-3 mb-2 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('b-dividends.monthly')}{year ? ` · ${year}` : ''}</h2>
              <CategoryLegend categories={presentCategories} />
            </div>
            <IncomeMonthlyChart data={months} />
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {tr('b-dividends.monthlyNote')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            <div className={`${card} p-4`}>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{tr('b-dividends.byType', { scope: scopeLabel })}</h2>
              <DistributionPieChart
                data={categories.map((c) => ({ id: c.key, symbol: c.label, value: c.value }))}
                colorOf={(s) => CATEGORY_COLORS[s.id as IncomeCategory] ?? '#94a3b8'}
              />
            </div>
            <div className={`${card} p-4`}>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{tr('b-dividends.byYear')}</h2>
              <IncomeYearBars years={yearRows} />
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-3">{tr('b-dividends.growth')}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-5">
            <div className={`${card} p-4`}>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{tr('b-dividends.byWallet')}</h2>
              <ShareBars rows={walletsSplit} colorOf={(r) => walletColor(r.key)} />
            </div>
            <div className={`${card} p-4 lg:col-span-2 min-w-0`}>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{tr('b-dividends.mbm')}</h2>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-2">{tr('b-dividends.mbmNote')}</p>
              <SeasonalityGrid grid={grid} />
            </div>
          </div>

          {staking.length > 0 && (
            <div className={`${card} p-4 mb-5 grid grid-cols-1 sm:grid-cols-3 gap-4`}>
              <div>
                <div className="text-xs text-slate-400 dark:text-slate-500">{tr('b-dividends.stakeThen')}</div>
                <div className="text-lg font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatUSD(stakingReceived)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400 dark:text-slate-500">{tr('b-dividends.stakeNow')}</div>
                <div className={`text-lg font-bold tabular-nums ${stakingNow >= stakingReceived ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {formatUSD(stakingNow)}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 self-center">
                {tr('b-dividends.stakeNote')}
                {stakingUnpriced > 0 && tr('b-dividends.unpriced', { count: stakingUnpriced })}
                {stakingUnvalued > 0 && tr('b-dividends.unvalued', { count: stakingUnvalued })}
              </p>
            </div>
          )}

          <div className={`${card} overflow-hidden mb-5`}>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('b-dividends.topSources', { scope: scopeLabel })}</h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">{tr('b-dividends.sources', { n: sources.length })}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.source')}</th>
                    <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.wallet')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.payments')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.since')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.last')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.ttm')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium" title={tr('b-dividends.col.worthTitle')}>{tr('b-dividends.col.worth')}</th>
                    <th className="text-right px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium w-48">{tr('b-dividends.col.total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.slice(0, sourceCount).map((s) => {
                    const now = s.kind === 'Staking' ? worthNow(s.units, s.unitSymbol, prices) : null;
                    return (
                      <tr key={s.key} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0">
                        <td className="px-4 py-2">
                          <Link to={`/asset/${s.assetId}`} className="font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                            {s.label}
                          </Link>
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap" style={{ background: `${CATEGORY_COLORS[s.category]}22`, color: CATEGORY_COLORS[s.category] }}>
                            {s.category}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">{s.walletIds.map(walletName).join(', ')}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400">{s.count}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400">{formatDateShort(s.first)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400">{formatDateShort(s.last)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{s.ttm > 0 ? formatUSD(s.ttm) : '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {now === null ? (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          ) : (
                            <span className={now >= s.total ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'} title={`${formatQuantity(s.units)} ${s.unitSymbol}`}>
                              {formatUSD(now)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 shrink-0">
                              <div className="h-full rounded-full" style={{ width: `${Math.max(s.share * 100, 2)}%`, background: CATEGORY_COLORS[s.category] }} />
                            </div>
                            <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400" title={s.unvaluedCount > 0 ? tr('b-dividends.unvaluedTitle', { n: s.unvaluedCount }) : undefined}>
                              {formatUSD(s.total)}
                              {s.unvaluedCount > 0 && <span className="text-amber-500">*</span>}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {sources.length > sourceCount && (
              <button
                onClick={() => setSourceCount((n) => n + SOURCES_PAGE * 3)}
                className="w-full py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:dark:text-emerald-400 border-t border-slate-100 dark:border-slate-800"
              >
                {tr('b-dividends.more', { n: sources.length - sourceCount })}
              </button>
            )}
          </div>

          <div className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{tr('b-dividends.allPayments', { scope: scopeLabel })}</h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">{tr('b-dividends.payments', { n: payments.length })}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left px-4 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.date')}</th>
                    <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.type')}</th>
                    <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.from')}</th>
                    <th className="text-left px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.wallet')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.received')}</th>
                    <th className="text-right px-3 py-2 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('b-dividends.col.value')}</th>
                    <th className="w-16" />
                  </tr>
                </thead>
                <tbody>
                  {payments.slice(0, paymentCount).map((e) => (
                    <tr key={e.id} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0 group">
                      <td className="px-4 py-2 tabular-nums text-slate-500 dark:text-slate-400">{formatDateShort(e.date)}</td>
                      <td className="px-3 py-2">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${KIND_BADGE[e.kind]}`} title={e.category}>
                          {KIND_LABEL[e.kind]}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-medium">
                        <Link to={`/asset/${e.sourceAssetId}`} className="text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
                          {e.kind === 'Interest' ? e.unitSymbol : e.sourceLabel}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{walletName(e.walletId)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {formatQuantity(e.units)} {e.unitSymbol}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {e.unvalued ? (
                          <span className="text-xs font-normal text-amber-500" title={tr('b-dividends.noPriceTitle')}>{tr('b-dividends.noPrice')}</span>
                        ) : e.valueUSD < 0 ? (
                          <span className="text-rose-600 dark:text-rose-400" title={tr('b-dividends.negTitle')}>{formatUSD(e.valueUSD)}</span>
                        ) : (
                          formatUSD(e.valueUSD)
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => setEditingTransaction(e.transaction)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                            title={tr('common.edit')}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => handleDelete(e.transaction)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                            title={tr('common.delete')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {payments.length > paymentCount && (
              <button
                onClick={() => setPaymentCount((n) => n + PAYMENTS_PAGE)}
                className="w-full py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:dark:text-emerald-400 border-t border-slate-100 dark:border-slate-800"
              >
                {tr('b-dividends.more', { n: payments.length - paymentCount })}
              </button>
            )}
          </div>
        </>
      )}

      {showForm && <TransactionForm defaultTransactionType="Dividend" onSave={(data) => addTransaction(data)} onClose={() => setShowForm(false)} />}
      {editingTransaction && (
        <TransactionForm
          transaction={editingTransaction}
          defaultAssetClass={editingTransaction.assetClass}
          onSave={(data) => updateTransaction(editingTransaction.id, data)}
          onClose={() => setEditingTransaction(undefined)}
        />
      )}
    </div>
  );
}
