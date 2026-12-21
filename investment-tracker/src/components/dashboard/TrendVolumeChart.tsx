import { useEffect, useRef, useState } from 'react';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import type { ClassTrendPoint } from '../../selectors/classTrend';
import type { MonthlyVolumePoint } from '../../selectors/transactionSelectors';
import { formatUSD } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { TooltipBox } from '../shared/ChartTooltip';
import { t } from '../../i18n';

const Y_AXIS_WIDTH = 56;
const MARGIN = { top: 4, right: 8, bottom: 0, left: 8 };
const DAY = 86_400_000;

const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const monthKey = (t: number) => isoOf(t).slice(0, 7);
const compact = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}$${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10_000 ? 0 : 1)}k` : `${v < 0 ? '−' : ''}$${Math.round(Math.abs(v))}`);

/**
 * One chart in two stacked panels that share a time axis: the class's value over time above, and what was put in
 * (green, up) and taken out (red, down) each month underneath it. The two used to be separate cards side by side,
 * so a jump in the line and the deposit behind it sat in different places with different x-axes.
 */
export function TrendVolumeChart({ trend, volume }: { trend: ClassTrendPoint[]; volume: MonthlyVolumePoint[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (trend.length === 0 && volume.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noHistory')}</div>;
  }

  const series = trend.map((p) => ({ t: Date.parse(p.date), total: p.total }));
  const firstMs = series.length > 0 ? series[0].t : Date.parse(`${volume[0].month}-01`);
  const lastMs = series.length > 0 ? series[series.length - 1].t : Date.parse(`${volume[volume.length - 1].month}-28`);
  // Bars sit mid-month on the shared axis; only months inside the trend's span are drawn.
  const bars = volume
    .map((v) => ({ t: Date.parse(`${v.month}-15`), month: v.month, inflow: v.inflow, outflow: -v.outflow }))
    .filter((b) => b.month >= monthKey(firstMs) && b.month <= monthKey(lastMs));
  const byMonth = new Map(volume.map((v) => [v.month, v]));

  // Bar width follows the zoom: about a third of a month's width on screen.
  const plotW = Math.max(0, width - Y_AXIS_WIDTH - MARGIN.left - MARGIN.right);
  const months = Math.max(1, (lastMs - firstMs) / (30.4 * DAY));
  const barSize = Math.max(2, Math.min(16, (plotW / months) * 0.4));
  const domain: [number, number] = [firstMs, lastMs];

  const xTicks = (() => {
    const count = Math.max(2, Math.min(8, Math.floor(plotW / 110)));
    return Array.from({ length: count }, (_, i) => Math.round(firstMs + ((lastMs - firstMs) * i) / (count - 1)));
  })();

  return (
    <div ref={wrapRef}>
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={series} margin={MARGIN}>
          <defs>
            <linearGradient id="trendVolGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="t" type="number" domain={domain} ticks={xTicks} tick={false} axisLine={false} tickLine={false} height={4} />
          <YAxis tickFormatter={(v) => compact(Number(v))} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} width={Y_AXIS_WIDTH} />
          <Tooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as { t: number; total: number | null } | undefined;
              if (!active || !point) return null;
              const vol = byMonth.get(monthKey(point.t));
              return (
                <TooltipBox title={formatDateShort(isoOf(point.t))}>
                  <div className="flex items-center gap-2 leading-5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#059669' }} />
                    <span className="flex-1">{t('dash.value')}</span>
                    <span className="tabular-nums font-medium">{point.total === null ? t('dash.notRecorded') : formatUSD(point.total)}</span>
                  </div>
                  {vol && (vol.inflow > 0 || vol.outflow > 0) && (
                    <div className="mt-1 pt-1 text-[10px] opacity-80 border-t border-slate-400/30">
                      {point.t && monthKey(point.t)}: {t('dash.inOut', { inflow: formatUSD(vol.inflow), outflow: formatUSD(vol.outflow) })}
                    </div>
                  )}
                </TooltipBox>
              );
            }}
          />
 {/* `null` = a day the class wasn't measured: the line breaks there (connectNulls is off). */}
          <Area type="monotone" dataKey="total" stroke="#059669" strokeWidth={2} fill="url(#trendVolGradient)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>

      <ResponsiveContainer width="100%" height={110}>
        <BarChart data={bars} margin={{ ...MARGIN, top: 0 }} stackOffset="sign">
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical />
          <XAxis
            dataKey="t"
            type="number"
            domain={domain}
            ticks={xTicks}
            tickFormatter={(t) => formatDateShort(isoOf(Number(t)))}
            tick={{ fontSize: 11, fill: tickColor }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tickFormatter={(v) => compact(Number(v))} tick={{ fontSize: 10, fill: tickColor }} axisLine={false} tickLine={false} width={Y_AXIS_WIDTH} tickCount={3} />
          <ReferenceLine y={0} stroke={isDark ? '#64748b' : '#94a3b8'} strokeOpacity={0.6} />
          <Tooltip
            content={<ChartTooltip labelFormat={(t) => monthKey(Number(t))} order="asis" format={(v) => formatUSD(Math.abs(v))} />}
          />
          <Bar dataKey="inflow" name={t('dash.in')} fill="#059669" barSize={barSize} isAnimationActive={false} />
          <Bar dataKey="outflow" name={t('dash.out')} fill="#ef4444" barSize={barSize} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">{t('dash.trendNote')}</p>
    </div>
  );
}
