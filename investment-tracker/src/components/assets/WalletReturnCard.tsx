import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { AssetDef, Transaction } from '../../types';
import { annualReturns, type PriceLookup } from '../../selectors/returnSelectors';
import { planInputsFrom, walletPerformance, type PlanCurrencyInputs } from '../../selectors/walletPerformance';
import { useWalletPlanStore, type WalletPlanInputs } from '../../store/walletPlanStore';
import { getTodayISO } from '../../utils/dateUtils';
import { readJSON, writeJSON } from '../../utils/localJson';
import { InfoTip } from '../shared/InfoTip';
import { formatCurrency, formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { t, locale } from '../../i18n';

interface Props {
  /** Storage key for the plan inputs: the wallet id, plus the caixinha when one is picked. */
  scopeKey: string;
  /** "XP", or "NuBank · Carro". */
  label: string;
  transactions: Transaction[];
  assets: AssetDef[];
  prices: PriceLookup;
  today: string;
  /** The wallet's own currency (BRL for XP), offered as an alternative to USD. Null for a USD wallet. */
  nativeCurrency: string | null;
  /** Today's wallet value as the page shows it (live prices), USD. */
  liveValueUSD: number;
  /** Live USD per unit, to express `liveValueUSD` in the native currency. */
  liveFx: Record<string, number>;
  /** Price history still arriving — figures may move. */
  loading?: boolean;
}

const CURRENCY_KEY = 'investment-wallet-return-currency';




const tone = (v: number | null) =>
  v === null || Math.abs(v) < 0.0005 ? 'text-slate-500 dark:text-slate-400'
    : v > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
const signedPct = (v: number | null, dp = 1) =>
  v === null ? '—' : `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(dp)}%`;


function Kpi({ label, value, sub, tip, valueClass, big }: {
  label: string;
  value: string;
  sub?: ReactNode;
  tip: ReactNode;
  valueClass?: string;
  big?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
        {label}
        <InfoTip>{tip}</InfoTip>
      </div>
      <div className={`${big ? 'text-2xl' : 'text-lg'} font-bold leading-tight tabular-nums truncate ${valueClass ?? 'text-slate-800 dark:text-slate-100'}`}>
        {value}
      </div>
      {sub && <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{sub}</div>}
    </div>
  );
}


const monthLabel = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
};


/**
 * How a single wallet grows: annual return (XIRR), holdings performance (TWR),
 * value vs. money put in, a year-by-year table, and a plan that compounds the
 * wallet's own rate forward. See CLAUDE.md § Wallet return & plan.
 */
export function WalletReturnCard({
  scopeKey,
  label,
  transactions,
  assets,
  prices,
  today,
  nativeCurrency,
  liveValueUSD,
  liveFx,
  loading,
}: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';

  const [preferNative, setPreferNative] = useState<boolean>(() => readJSON<string>(CURRENCY_KEY, 'USD') === 'native');
  const currency = preferNative && nativeCurrency ? nativeCurrency : 'USD';
  const fmt = (v: number) => (currency === 'USD' ? formatUSD(v) : formatCurrency(v, currency));
  const compact = (v: number) =>
    v.toLocaleString(currency === 'BRL' ? 'pt-BR' : 'en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 });

  const liveValue = currency === 'USD'
    ? liveValueUSD
    : liveFx[currency] ? liveValueUSD / liveFx[currency] : undefined;

  const perf = useMemo(
    () => walletPerformance(transactions, assets, prices, currency, today, liveValue),
    [transactions, assets, prices, currency, today, liveValue],
  );
  const years = useMemo(
    () => annualReturns(transactions, assets, prices, today, undefined, currency),
    [transactions, assets, prices, today, currency],
  );

  // ── Planner inputs, published for the Plan page (/plan) in both currencies ──
  const otherCurrency = nativeCurrency && nativeCurrency !== 'USD' ? (currency === 'USD' ? nativeCurrency : 'USD') : null;
  const otherLive = otherCurrency === null
    ? undefined
    : otherCurrency === 'USD'
      ? liveValueUSD
      : liveFx[otherCurrency] ? liveValueUSD / liveFx[otherCurrency] : undefined;
  const otherPerf = useMemo(
    () => (otherCurrency ? walletPerformance(transactions, assets, prices, otherCurrency, today, otherLive) : null),
    [transactions, assets, prices, otherCurrency, today, otherLive],
  );
  const otherYears = useMemo(
    () => (otherCurrency ? annualReturns(transactions, assets, prices, today, undefined, otherCurrency) : []),
    [transactions, assets, prices, today, otherCurrency],
  );
  const publish = useWalletPlanStore((s) => s.publish);
  const location = useLocation();
  const byCurrency: Record<string, PlanCurrencyInputs> = {};
  if (perf) byCurrency[currency] = planInputsFrom(perf, years, today);
  if (otherPerf && otherCurrency) byCurrency[otherCurrency] = planInputsFrom(otherPerf, otherYears, today);
  // Serialised so the effect only fires when a figure actually changed.
  const publishKey = perf
    ? JSON.stringify({ scopeKey, label, sourceHref: location.pathname + location.search, nativeCurrency, byCurrency })
    : null;
  useEffect(() => {
    // Wait for price history: inputs computed from fallback prices would be replaced a moment later anyway.
    if (!publishKey || loading) return;
    publish({ ...(JSON.parse(publishKey) as Omit<WalletPlanInputs, 'updatedAt'>), updatedAt: getTodayISO() });
  }, [publishKey, loading, publish]);

  if (!perf) return null;

  const periodWord = perf.annualized ? t('assets.return.perYear') : ` ${t('assets.return.inMonths', { months: Math.round(perf.spanDays / 30.4) })}`;
  const chartData = perf.series.map((p) => ({ date: p.date, value: p.value, invested: p.netInvested }));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
          {t('assets.return.title', { label })}
          <InfoTip>
            {t('assets.return.info')}
            {perf.estimatedShare > 0.005 && ` ${t('assets.return.estimated', { pct: Math.round(perf.estimatedShare * 100) })}`}
          </InfoTip>
          {loading && <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">· {t('assets.return.loading')}</span>}
        </div>
        <div className="flex items-center gap-3">
          <Link
            to={`/plan?scope=${encodeURIComponent(scopeKey)}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <CalendarClock size={13} /> {t('assets.return.planAhead')}
          </Link>
        {nativeCurrency && nativeCurrency !== 'USD' && (
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
            {(['USD', nativeCurrency] as const).map((c) => {
              const active = currency === c;
              return (
                <button
                  key={c}
                  onClick={() => {
                    const native = c !== 'USD';
                    setPreferNative(native);
                    writeJSON(CURRENCY_KEY, native ? 'native' : 'USD');
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    active
                      ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
        <Kpi
          big
          label={perf.annualized ? t('assets.return.annual') : t('assets.return.soFar')}
          value={`${signedPct(perf.moneyWeighted)}${perf.moneyWeighted !== null ? periodWord : ''}`}
          valueClass={tone(perf.moneyWeighted)}
          sub={perf.annualized ? t('assets.return.xirrSince', { month: monthLabel(perf.firstDate) }) : t('assets.return.underAYear')}
          tip={
            <>
              {t('assets.return.xirrTip')}
            </>
          }
        />
        <Kpi
          label={t('assets.return.holdings')}
          value={`${signedPct(perf.timeWeighted)}${perf.timeWeighted !== null && perf.timeWeightedAnnualized ? t('assets.return.perYear') : ''}`}
          valueClass={tone(perf.timeWeighted)}
          sub={perf.timeWeightedAnnualized ? t('assets.return.twrInvested') : t('assets.return.twrNotAnnualised')}
          tip={
            <>
              {t('assets.return.twrTip')}
            </>
          }
        />
        <Kpi label={t('assets.return.putIn')} value={fmt(perf.netInvested)} sub={t('assets.return.putInSub')} tip={t('assets.return.putInTip')} />
        <Kpi label={t('assets.return.valueNow')} value={fmt(perf.currentValue)} tip={t('assets.return.valueNowTip')} />
        <Kpi
          label={t('assets.return.gain')}
          value={`${perf.gain >= 0 ? '+' : '−'}${fmt(Math.abs(perf.gain))}`}
          valueClass={tone(perf.gain)}
          sub={perf.netInvested > 0 ? t('assets.return.onPutIn', { pct: signedPct(perf.gain / perf.netInvested) }) : undefined}
          tip={t('assets.return.gainTip')}
        />
      </div>

      {/* Value vs. money put in */}
      {chartData.length > 1 && (
        <div className="mb-4">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('assets.return.valueVsPutIn')}</div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="walletValueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="date" tickFormatter={monthLabel} tick={{ fontSize: 10, fill: tickColor }} minTickGap={24} />
              <YAxis tickFormatter={compact} tick={{ fontSize: 10, fill: tickColor }} width={64} />
              <Tooltip
                content={<ChartTooltip labelFormat={(l) => monthLabel(String(l))} format={(v) => fmt(v)} />}
              />
              <Area type="monotone" dataKey="value" name={t('assets.return.value')} stroke="#6366f1" strokeWidth={2} fill="url(#walletValueFill)" isAnimationActive={false} />
              <Area type="stepAfter" dataKey="invested" name={t('assets.return.putIn')} stroke={isDark ? '#94a3b8' : '#64748b'} strokeDasharray="4 3" strokeWidth={1.5} fill="none" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Year by year */}
      {years.length > 0 && (
        <div className="mb-4 overflow-x-auto">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('assets.return.yearByYear')}</div>
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="text-slate-400 dark:text-slate-500 text-left">
                <th className="py-1 pr-3 font-medium">{t('assets.return.year')}</th>
                <th className="py-1 pr-3 font-medium text-right">{t('assets.return.start')}</th>
                <th className="py-1 pr-3 font-medium text-right">{t('assets.return.putIn')}</th>
                <th className="py-1 pr-3 font-medium text-right">{t('assets.return.end')}</th>
                <th className="py-1 pr-3 font-medium text-right">{t('assets.return.gain')}</th>
                <th className="py-1 font-medium text-right">
                  <span className="inline-flex items-center gap-1 justify-end">
                    {t('assets.return.return')}
                    <InfoTip>
                      {t('assets.return.yearTip')}
                    </InfoTip>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...years].reverse().map((y) => (
                <tr key={y.year} className="border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                  <td className="py-1 pr-3">
                    {y.label}
                    {y.isPartial && !y.label.includes('YTD') && <span className="text-slate-400 dark:text-slate-500"> · {t('assets.return.partial')}</span>}
                  </td>
                  <td className="py-1 pr-3 text-right">{fmt(y.startValue)}</td>
                  <td className="py-1 pr-3 text-right">{fmt(y.netFlow)}</td>
                  <td className="py-1 pr-3 text-right">{fmt(y.endValue)}</td>
                  <td className={`py-1 pr-3 text-right ${tone(y.profitUSD)}`}>{`${y.profitUSD >= 0 ? '+' : '−'}${fmt(Math.abs(y.profitUSD))}`}</td>
                  <td className={`py-1 text-right font-semibold ${tone(y.returnPct === null ? null : y.returnPct / 100)}`}>
                    {y.returnPct === null ? '—' : signedPct(y.returnPct / 100)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}
