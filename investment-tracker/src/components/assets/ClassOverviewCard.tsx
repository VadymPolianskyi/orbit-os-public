import { useState, type ReactNode } from 'react';
import { BarChart, Bar, XAxis, YAxis, ReferenceLine, Cell, LabelList, ResponsiveContainer } from 'recharts';
import { Info, TrendingUp, TrendingDown } from 'lucide-react';
import type { ClassPnL } from '../../selectors/portfolioSelectors';
import type { YearlyReturn } from '../../selectors/returnSelectors';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

interface Props {
  /** "Total Stock" / "XP balance"; omitted for classes that show their balance elsewhere. */
  balanceLabel?: string;
  balanceUSD?: number;
  /** Native-currency line under the balance, e.g. "R$ 14.918,67". */
  balanceNative?: string | null;
  pnl?: ClassPnL;
  returns?: YearlyReturn[];
  returnsTitle?: string;
  /** Loading hint shown instead of the chart while price history is still arriving. */
  returnsLoading?: boolean;
  /** Explains what the yearly figures are measured on — kept behind an (i) so it doesn't take a paragraph. */
  returnsNote?: ReactNode;
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${formatUSD(Math.abs(v))}`;
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;
const tone = (v: number | null) =>
  v === null || Math.abs(v) < 0.005 ? 'text-slate-400 dark:text-slate-500'
    : v > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
const barFill = (r: number | null) => (r === null || r === 0 ? '#94a3b8' : r > 0 ? '#10b981' : '#ef4444');

/**
 * The strip at the top of an asset-class page: what you hold, what it has made
 * (realized vs unrealized), and how each year went — one compact card instead of
 * three stacked ones. Hovering a year reads out its figures above the bars.
 */
export function ClassOverviewCard({ balanceLabel, balanceUSD, balanceNative, pnl, returns = [], returnsTitle, returnsLoading, returnsNote }: Props) {
  const { theme } = useTheme();
  const tick = theme === 'dark' ? '#cbd5e1' : '#64748b';
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [split, setSplit] = useState<'unrealized' | 'realized' | null>(null);

  const showReturns = returns.length > 0 || returnsLoading;
  const shown = returns.length > 0 ? returns[hoverIdx ?? returns.length - 1] : null;

  const absU = pnl ? Math.abs(pnl.unrealizedGainLoss) : 0;
  const absR = pnl ? Math.abs(pnl.realizedGainLoss) : 0;
  const unrealizedShare = absU + absR > 0 ? absU / (absU + absR) : 0.5;

  return (
    <div className={`bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5 grid gap-x-0 gap-y-5 ${showReturns && (pnl || balanceUSD !== undefined) ? 'md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]' : ''}`}>
      {(pnl || balanceUSD !== undefined) && (
        <div className={`min-w-0 ${showReturns ? 'md:pr-8' : ''}`}>
          {balanceUSD !== undefined && (
            <div>
              <div className="text-xs text-slate-400 dark:text-slate-500">{balanceLabel}</div>
              <div className="text-2xl font-bold leading-tight text-slate-800 dark:text-slate-100 tabular-nums">{formatUSD(balanceUSD)}</div>
              {balanceNative && <div className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">{balanceNative}</div>}
            </div>
          )}
          {pnl && (
            <div className={balanceUSD !== undefined ? 'mt-3' : ''}>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                {t('assets.pnl.total')}
                {pnl.totalGainLoss >= 0 ? <TrendingUp size={12} className="text-emerald-500" /> : <TrendingDown size={12} className="text-red-500" />}
              </div>
              <div className={`text-xl font-bold tabular-nums ${tone(pnl.totalGainLoss)}`}>{signed(pnl.totalGainLoss)}</div>
              {/* Where the total came from: still-floating vs locked in. Hover a half to isolate it. */}
              <div className="mt-2 flex h-1.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800" onMouseLeave={() => setSplit(null)}>
                <div
                  onMouseEnter={() => setSplit('unrealized')}
                  className={`transition-opacity ${pnl.unrealizedGainLoss >= 0 ? 'bg-sky-500' : 'bg-red-400'} ${split === 'realized' ? 'opacity-30' : ''}`}
                  style={{ width: `${unrealizedShare * 100}%` }}
                />
                <div
                  onMouseEnter={() => setSplit('realized')}
                  className={`transition-opacity ${pnl.realizedGainLoss >= 0 ? 'bg-emerald-500' : 'bg-red-600'} ${split === 'unrealized' ? 'opacity-30' : ''}`}
                  style={{ width: `${(1 - unrealizedShare) * 100}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between gap-3 text-[11px]" onMouseLeave={() => setSplit(null)}>
                <span onMouseEnter={() => setSplit('unrealized')} className={`transition-opacity ${split === 'realized' ? 'opacity-40' : ''}`}>
                  <span className="text-slate-400 dark:text-slate-500">{t('assets.overview.unrealized')} </span>
                  <span className={`font-semibold tabular-nums ${tone(pnl.unrealizedGainLoss)}`}>{signed(pnl.unrealizedGainLoss)}</span>
                  <span className="text-slate-400 dark:text-slate-500"> · {t('assets.overview.held')}</span>
                </span>
                <span onMouseEnter={() => setSplit('realized')} className={`transition-opacity ${split === 'unrealized' ? 'opacity-40' : ''}`}>
                  <span className="text-slate-400 dark:text-slate-500">{t('assets.overview.realized')} </span>
                  <span className={`font-semibold tabular-nums ${tone(pnl.realizedGainLoss)}`}>{signed(pnl.realizedGainLoss)}</span>
                  <span className="text-slate-400 dark:text-slate-500"> · {t('assets.overview.sold')}</span>
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {showReturns && (
        <div className={`min-w-0 ${pnl || balanceUSD !== undefined ? 'md:border-l md:border-slate-100 md:dark:border-slate-800 md:pl-8 border-t md:border-t-0 border-slate-100 dark:border-slate-800 pt-4 md:pt-0' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 mb-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap text-slate-600 dark:text-slate-300">
              {returnsTitle ?? t('assets.overview.yearlyReturn')}
              {returnsNote && (
                <span className="relative group">
                  <Info size={12} className="text-slate-400 dark:text-slate-500 cursor-help" />
                  <span className="max-md:hidden pointer-events-none absolute left-0 top-5 z-20 w-72 max-w-[calc(100vw-2rem)] rounded-lg bg-slate-800 text-slate-100 text-[11px] font-normal leading-snug p-2.5 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                    {returnsNote}
                  </span>
                </span>
              )}
            </div>
            {shown && (
              <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 sm:text-right">
                <span className="font-semibold text-slate-700 dark:text-slate-200">{shown.label}</span>
                {' '}
                <span className={`font-semibold ${tone(shown.returnPct)}`}>{shown.returnPct === null ? '—' : signedPct(shown.returnPct)}</span>
                {' · '}
                <span className={tone(shown.profitUSD)}>{signed(shown.profitUSD)}</span>
                {' · '}{formatUSD(shown.startValue)} → {formatUSD(shown.endValue)}
              </div>
            )}
          </div>
          {returns.length === 0 ? (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">{t('assets.overview.loadingHistory')}</p>
          ) : (
            <ResponsiveContainer width="100%" height={118}>
              <BarChart data={returns} margin={{ top: 14, right: 4, bottom: 0, left: 4 }} onMouseLeave={() => setHoverIdx(null)}>
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} height={18} />
                {/* Hidden axis, padded both ways so a negative bar and its label clear the year labels. */}
                <YAxis
                  hide
                  domain={[
                    (min: number) => Math.min(min, 0) - Math.max(Math.abs(min), 10) * 0.8,
                    (max: number) => Math.max(max, 0) + Math.max(Math.abs(max), 10) * 0.2,
                  ]}
                />
                <ReferenceLine y={0} stroke="#94a3b8" strokeOpacity={0.5} />
                <Bar
                  dataKey={(d: YearlyReturn) => d.returnPct ?? 0}
                  radius={[3, 3, 3, 3]}
                  maxBarSize={56}
                  isAnimationActive={false}
                  minPointSize={2}
                  onMouseEnter={(_, i) => setHoverIdx(i)}
                >
                  {returns.map((d, i) => (
                    <Cell key={d.year} fill={barFill(d.returnPct)} fillOpacity={(d.isPartial ? 0.6 : 1) * (hoverIdx !== null && hoverIdx !== i ? 0.45 : 1)} />
                  ))}
                  <LabelList
                    dataKey={(d: YearlyReturn) => d.returnPct}
                    position="top"
                    fontSize={10}
                    fill={tick}
                    formatter={(v: unknown) => (typeof v === 'number' ? signedPct(v) : '')}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
}
