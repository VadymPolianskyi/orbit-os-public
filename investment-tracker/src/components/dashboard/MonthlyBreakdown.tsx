import type { ReactNode } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot, ResponsiveContainer } from 'recharts';
import type { MonthlyByClassPoint } from '../../selectors/portfolioSelectors';
import { monthlyStats, monthNet, notableMonths } from '../../selectors/monthlyStats';
import { ALL_CLASSES } from '../../utils/classColors';
import { useClassColors } from '../../store/classColorStore';
import { formatUSD } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip, TooltipBox } from '../shared/ChartTooltip';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';
import { shortMonth } from './monthNames';

const monthName = (m: string) => `${shortMonth(Number(m.slice(5, 7)))} ${m.slice(0, 4)}`;
const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));

/** $1.2k / $850 — short enough to print on top of a bar. */
function compact(v: number, signed = false): string {
  const abs = Math.abs(v);
  const body = abs >= 1000 ? `$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k` : `$${Math.round(abs)}`;
  return `${v < 0 ? '−' : signed && v > 0 ? '+' : ''}${body}`;
}

function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`text-lg font-bold leading-tight ${
          tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'bad' ? 'text-red-500 dark:text-red-400' : 'text-slate-800 dark:text-slate-100'
        }`}
      >
        {value}
      </div>
      {hint && <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{hint}</div>}
    </div>
  );
}

/**
 * Full-width monthly chart with its numbers written out: a row of totals over
 * the chart, a per-class breakdown instead of a bare legend, and the amount
 * printed on top of the biggest months.
 *  - `flows`: deposits (+) and withdrawals (−) per class — "capital deployed".
 *  - `income`: interest, staking rewards and dividends received.
 * Without `full` only the bare chart is drawn (the small cards on the Income and Dividends pages).
 */
interface FlowRow { name?: string | number; value?: number | string; color?: string }

/**
 * Hover card for the capital-flows chart. A month can carry deposits into some
 * classes and withdrawals out of others at once, so both are listed — the
 * standard stacked tooltip drops anything at or below zero, which hid exactly
 * the money that left. Sections show their own subtotal, then the month's net.
 */
function FlowsTooltip({ active, payload, label }: { active?: boolean; payload?: FlowRow[]; label?: string | number }) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = payload.filter((p) => Number(p.value) !== 0 && !Number.isNaN(Number(p.value)));
  if (rows.length === 0) return null;
  const deposits = rows.filter((p) => Number(p.value) > 0).sort((a, b) => Number(b.value) - Number(a.value));
  const withdrawals = rows.filter((p) => Number(p.value) < 0).sort((a, b) => Number(a.value) - Number(b.value));
  const sum = (list: FlowRow[]) => list.reduce((s, p) => s + Number(p.value), 0);
  const net = sum(deposits) + sum(withdrawals);
  const section = (title: string, list: FlowRow[], tone: string) =>
    list.length > 0 && (
      <div className="mt-1">
        <div className="flex items-center justify-between gap-4 text-[10px] uppercase tracking-wide opacity-70">
          <span>{title}</span>
          <span className={`tabular-nums font-semibold ${tone}`}>{formatUSD(sum(list))}</span>
        </div>
        {list.map((p) => (
          <div key={String(p.name)} className="flex items-center gap-2 leading-5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <span className="tabular-nums font-medium">{formatUSD(Number(p.value))}</span>
          </div>
        ))}
      </div>
    );
  return (
    <TooltipBox title={monthName(String(label))} minWidth={180}>
      {section(t('dash.mb.deposited'), deposits, 'text-emerald-400')}
      {section(t('dash.mb.withdrawn'), withdrawals, 'text-red-400')}
      {deposits.length > 0 && withdrawals.length > 0 && (
        <div className="mt-1.5 pt-1 flex items-center justify-between border-t border-slate-400/30 font-semibold">
          <span>{t('dash.mb.net')}</span>
          <span className="tabular-nums">{net >= 0 ? '+' : '−'}{formatUSD(Math.abs(net))}</span>
        </div>
      )}
    </TooltipBox>
  );
}

export function MonthlyBreakdown({ data, kind, full = false }: { data: MonthlyByClassPoint[]; kind: 'flows' | 'income'; full?: boolean }) {
  const { theme } = useTheme();
  const colors = useClassColors();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const labelColor = isDark ? '#e2e8f0' : '#334155';

  const stats = monthlyStats(data);
  const presentClasses = ALL_CLASSES.filter((cls) => data.some((d) => (d[cls] ?? 0) !== 0));
  if (data.length === 0 || presentClasses.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">
        {kind === 'flows' ? t('dash.mb.noFlows') : t('dash.mb.noIncome')}
      </div>
    );
  }

  const last12 = (() => {
    const lastIdx = monthIndex(data[data.length - 1].month);
    return data.filter((d) => monthIndex(d.month) > lastIdx - 12).reduce((s, d) => s + monthNet(d), 0);
  })();

  const labelMonths = new Set(full ? notableMonths(data, 6) : []);
  const stackEdges = (row: MonthlyByClassPoint) => {
    let pos = 0;
    let neg = 0;
    for (const c of ALL_CLASSES) {
      const v = row[c] ?? 0;
      if (v > 0) pos += v;
      else neg += v;
    }
    return { pos, neg };
  };

  return (
    <div>
      {full && <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        {kind === 'flows' ? (
          <>
            <Stat label={t('dash.mb.netDeployed')} value={formatUSD(stats.net)} hint={t('dash.mb.overMonths', { count: stats.months })} tone={stats.net >= 0 ? 'good' : 'bad'} />
            <Stat label={t('dash.mb.deposited')} value={formatUSD(stats.inflow)} hint={t('dash.mb.moneyIn')} tone="good" />
            <Stat label={t('dash.mb.withdrawn')} value={formatUSD(Math.abs(stats.outflow))} hint={t('dash.mb.moneyOut')} tone={stats.outflow < 0 ? 'bad' : undefined} />
            <Stat label={t('dash.mb.avgPerMonth')} value={formatUSD(stats.avgPerMonth)} hint={t('dash.mb.netEmptyCounted')} />
            <Stat label={t('dash.mb.biggestMonth')} value={stats.best ? formatUSD(stats.best.net) : '—'} hint={stats.best ? monthName(stats.best.month) : undefined} />
          </>
        ) : (
          <>
            <Stat label={t('dash.mb.received')} value={formatUSD(stats.net)} hint={t('dash.mb.overMonths', { count: stats.months })} tone="good" />
            <Stat label={t('dash.mb.avgPerMonth')} value={formatUSD(stats.avgPerMonth)} hint={t('dash.mb.emptyCounted')} />
            <Stat label={t('dash.mb.last12')} value={formatUSD(last12)} hint={t('dash.mb.upToLatest')} />
            <Stat label={t('dash.mb.bestMonth')} value={stats.best ? formatUSD(stats.best.net) : '—'} hint={stats.best ? monthName(stats.best.month) : undefined} />
            <Stat
              label={t('dash.mb.mainSource')}
              value={stats.byClass[0] ? assetClassLabel(stats.byClass[0].cls) : '—'}
              hint={stats.byClass[0] ? `${formatUSD(stats.byClass[0].total)} · ${(stats.byClass[0].share * 100).toFixed(0)}%` : undefined}
            />
          </>
        )}
      </div>}

      {full && <div className="flex flex-wrap gap-2 mb-3">
        {stats.byClass.map((c) => (
          <span
            key={c.cls}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
          >
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: colors[c.cls] }} />
            <span className="font-medium">{assetClassLabel(c.cls)}</span>
            <span className="tabular-nums">{formatUSD(c.total)}</span>
            <span className="text-slate-400 dark:text-slate-500 tabular-nums">{(c.share * 100).toFixed(0)}%</span>
          </span>
        ))}
      </div>}

      <ResponsiveContainer width="100%" height={full ? 320 : 220}>
        <BarChart data={data} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="month" tickFormatter={monthName} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} minTickGap={28} />
          <YAxis tickFormatter={(v) => compact(Number(v))} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} width={52} />
          {kind === 'flows' && <ReferenceLine y={0} stroke={isDark ? '#94a3b8' : '#64748b'} strokeOpacity={0.6} />}
          <Tooltip
            content={
              kind === 'flows'
                ? <FlowsTooltip />
                : <ChartTooltip order="stack" labelFormat={(m) => monthName(String(m))} format={(v) => formatUSD(v)} />
            }
          />
          {presentClasses.map((cls) => (
            <Bar key={cls} dataKey={cls} name={assetClassLabel(cls)} stackId="1" fill={colors[cls]} isAnimationActive={false} />
          ))}
          {data
            .filter((d) => labelMonths.has(d.month))
            .map((d) => {
              const net = monthNet(d);
              const { pos, neg } = stackEdges(d);
              const below = net < 0 && pos === 0;
              return (
                <ReferenceDot
                  key={d.month}
                  x={d.month}
                  y={below ? neg : pos}
                  r={0}
                  ifOverflow="visible"
                  label={(p: { viewBox?: { x?: number; y?: number } }) => (
                    <text
                      x={p.viewBox?.x ?? 0}
                      y={(p.viewBox?.y ?? 0) + (below ? 14 : -6)}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={700}
                      fill={labelColor}
                      stroke={isDark ? 'rgba(15,23,42,0.8)' : 'rgba(255,255,255,0.85)'}
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {compact(net, kind === 'flows')}
                    </text>
                  )}
                />
              );
            })}
        </BarChart>
      </ResponsiveContainer>
      {full && <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
        {kind === 'flows'
          ? t('dash.mb.flowsNote')
          : t('dash.mb.incomeNote')}
      </p>}
    </div>
  );
}
