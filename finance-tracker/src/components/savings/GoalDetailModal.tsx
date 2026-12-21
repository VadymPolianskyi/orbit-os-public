import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { Modal } from '../shared/Modal';
import { formatBRL, formatMonthKey } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import type { SavingsTarget } from '../../types';
import { t } from '../../i18n';
import { CURRENCY_SYMBOLS } from '../../utils/fxRates';
import { addMonths, PACE_WINDOW_MONTHS, type GoalProgress, type GoalWalletTotal } from '../../selectors/goalProgressSelectors';

interface Props {
  goal: SavingsTarget;
  progress: GoalProgress;
  walletTotals: GoalWalletTotal[];
  walletName: (id: string) => string;
  onClose: () => void;
}

/**
 * Longest projection the chart will draw. Past this, a trickle of a pace would
 * squash the real history into a sliver for a date nobody is planning around,
 * so the tail is dropped entirely rather than truncated — a dashed line that
 * stops in mid-air short of the target reads as a bug, and the ETA is stated
 * in words above the chart either way.
 */
const MAX_PROJECTED_MONTHS = 60;

export function GoalDetailModal({ goal, progress, walletTotals, walletName, onClose }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const tooltipStyle = {
    borderRadius: 12,
    border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
    background: isDark ? '#0f172a' : '#ffffff',
    fontSize: 12,
  };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  const { target, contributed, remaining, pct, reached, monthlyPace, monthsToTarget, etaMonth, history } = progress;

  // Real history, then a dashed tail at the current pace. The tail starts on the
  // last real point so the two series join up instead of floating apart.
  const projectedCount = monthsToTarget === null || monthsToTarget > MAX_PROJECTED_MONTHS ? 0 : monthsToTarget;
  const lastMonth = history.length > 0 ? history[history.length - 1].month : null;
  const data: { month: string; real?: number; projecao?: number }[] = history.map((h, i) => ({
    month: h.month,
    real: h.cumulative,
    // seed the projection on the final real point so the dashed line connects
    projecao: i === history.length - 1 && projectedCount > 0 ? h.cumulative : undefined,
  }));
  for (let i = 1; i <= projectedCount; i++) {
    data.push({
      month: lastMonth ? addMonths(lastMonth, i) : `+${i}`,
      projecao: contributed + monthlyPace * i,
    });
  }

  const stat = (label: string, value: string, tone?: string) => (
    <div key={label} className="min-w-0">
      <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">{label}</div>
      <div className={`text-sm font-semibold tabular-nums truncate ${tone ?? 'text-slate-800 dark:text-slate-100'}`}>
        {value}
      </div>
    </div>
  );

  return (
    <Modal title={goal.name} onClose={onClose} size="lg">
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {stat(t('savings.accumulated'), formatBRL(contributed))}
          {stat(t('savings.goal'), target > 0 ? formatBRL(target) : '—')}
          {stat(
            reached ? t('savings.surplus') : t('savings.toGo'),
            target > 0 ? formatBRL(reached ? contributed - target : remaining) : '—',
            reached ? 'text-emerald-600 dark:text-emerald-400' : undefined
          )}
          {stat(
            t('savings.paceWindow', { months: PACE_WINDOW_MONTHS }),
            t('savings.perMonth', { amount: formatBRL(monthlyPace) }),
            monthlyPace > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'
          )}
        </div>

        {target > 0 && (
          <div>
            <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((contributed / target) * 100))}%`,
                  backgroundColor: reached ? '#10b981' : goal.color,
                }}
              />
            </div>
            <p className="text-xs mt-1.5 text-slate-500 dark:text-slate-400">
              {reached ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">{t('savings.reachedPct', { pct: pct ?? 0 })}</span>
              ) : monthsToTarget !== null && etaMonth ? (
                <>
                  {t('savings.etaPrefix', { pct: pct ?? 0 })}{' '}
                  <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatMonthKey(etaMonth)}</strong>
                  {' '}({t('savings.months', { count: monthsToTarget })})
                </>
              ) : (
                <>{t('savings.noRecentDeposits', { pct: pct ?? 0 })}</>
              )}
            </p>
          </div>
        )}

        {history.length === 0 ? (
          <div className="text-sm text-slate-400 dark:text-slate-500 text-center py-8 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
            {t('savings.noDepositsInGoal')}
          </div>
        ) : (
          <div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('savings.evolution')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
              {t('savings.sinceFirstDeposit')}{projectedCount > 0 && t('savings.dashedProjection')}
            </p>
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={data} margin={{ top: 4, right: 40, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="month"
                  tickFormatter={formatMonthKey}
                  tick={{ fontSize: 10, fill: tickColor }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  // i18n-ignore
                  tickFormatter={(v) => `R$${Math.round(v / 100000)}k`}
                  tick={{ fontSize: 11, fill: tickColor }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelStyle={labelStyle}
                  labelFormatter={(l) => formatMonthKey(String(l))}
                  formatter={(v, name) => [formatBRL(Number(v ?? 0)), name === 'real' ? t('savings.accumulated') : t('savings.projection')]}
                />
                {target > 0 && (
                  <ReferenceLine
                    y={target}
                    stroke={goal.color}
                    strokeDasharray="4 4"
                    label={{ value: t('savings.goalLine'), position: 'right', fill: tickColor, fontSize: 10 }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="real"
                  stroke={goal.color}
                  fill={goal.color}
                  fillOpacity={0.15}
                  strokeWidth={2}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="projecao"
                  stroke={goal.color}
                  strokeDasharray="5 4"
                  strokeWidth={2}
                  strokeOpacity={0.6}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        {walletTotals.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('savings.wallets')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">
              {t('savings.walletsShareHint')}
            </p>
            <div className="space-y-2">
              {walletTotals.map((w) => {
                const share = contributed > 0 ? Math.max(0, w.contributed / contributed) : 0;
                return (
                  <div key={w.walletId}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs text-slate-600 dark:text-slate-300 truncate flex items-center gap-1.5">
                        {walletName(w.walletId)}
                        <span
                          className="text-[10px] text-slate-400 dark:text-slate-500 flex-shrink-0"
                          title={w.fromInvestment
                            ? t('savings.readFromInvestments')
                            : t('savings.loggedHereMonthly')}
                        >
                          {w.fromInvestment ? t('savings.investmentsShort') : t('savings.manual')}
                        </span>
                        {w.currency !== 'BRL' && w.nativeBalance !== null && (
                          <span
                            className="text-[10px] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1 flex-shrink-0 tabular-nums"
                            title={w.rate
                              ? t('savings.convertedAt', { rate: w.rate.toFixed(4), currency: w.currency })
                              : t('savings.noRateShowingBRL', { currency: w.currency })}
                          >
                            {CURRENCY_SYMBOLS[w.currency]} {(w.nativeBalance / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        )}
                      </span>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums flex-shrink-0">
                        {formatBRL(w.contributed)}
                        {contributed > 0 && (
                          <span className="text-slate-400 dark:text-slate-500 font-normal"> · {Math.round(share * 100)}%</span>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-50 dark:bg-slate-800/60 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(100, share * 100)}%`, backgroundColor: goal.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
