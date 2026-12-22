import { useRef, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot, ResponsiveContainer } from 'recharts';
import type { PerformanceRow } from '../../selectors/benchmarkSelectors';
import { ClassTooltip } from './ClassTooltip';
import { TradePopover } from './TradePopover';
import type { TradeMarker } from '../../selectors/tradeMarkers';
import { formatDateShort } from '../../utils/dateUtils';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

export function BenchmarkChart({
  rows,
  lines,
  loading,
  onRetry,
  note,
  markers = [],
  priceNow = {},
  brlPerUsdNow,
  walletNames = {},
}: {
  rows: PerformanceRow[];
  lines: { id: string; label: string; color: string; kind: 'segment' | 'benchmark' }[];
  loading: boolean;
  onRetry: () => void;
  /** What the percentages are measured from; repeated in the tooltip so a number is never ambiguous. */
  note: string;
  /** Buy/sell dots drawn on the user's own lines; click one for the trades behind it. */
  markers?: TradeMarker[];
  /** Latest USD price per symbol, for the "since you bought" line in the popup. */
  priceNow?: Record<string, number>;
  brlPerUsdNow?: number;
  walletNames?: Record<string, string>;
}) {
  const [selected, setSelected] = useState<{ marker: TradeMarker; left: number; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';

  if (lines.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.bench.pickLine')}</div>;
  }
  if (rows.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-500 text-sm">
        <span>{loading ? t('dash.bench.loadingHistory') : t('dash.bench.historyFailed')}</span>
        {!loading && (
          <button onClick={onRetry} className="text-xs underline decoration-dotted underline-offset-2 hover:text-slate-600 dark:hover:text-slate-300">
            {t('dash.tryAgain')}
          </button>
        )}
      </div>
    );
  }

  const rowByDate = new Map(rows.map((r) => [r.date, r]));
  const dots = markers
    .map((m) => ({ m, y: rowByDate.get(m.date)?.[m.segmentId] }))
    .filter((d): d is { m: TradeMarker; y: number } => typeof d.y === 'number');
  const labelOf = (id: string) => lines.find((l) => l.id === id)?.label ?? id;

  return (
    <div ref={wrapRef} className="relative" onClick={() => setSelected(null)}>
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
        <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} minTickGap={40} />
        <YAxis
          tickFormatter={(v) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
          tick={{ fontSize: 11, fill: tickColor }}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <ReferenceLine y={0} stroke={isDark ? '#e2e8f0' : '#475569'} strokeOpacity={0.55} strokeWidth={1} />
        <Tooltip
          content={<ClassTooltip byValue note={note} format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`} />}
          labelFormatter={(v) => formatDateShort(String(v))}
        />
        {/* Indices first, your own lines last, so the solid lines sit on top of the dashed ones. */}
        {[...lines].sort((a, b) => Number(b.kind === 'benchmark') - Number(a.kind === 'benchmark')).map((l) => (
          <Line
            key={l.id}
            type="monotone"
            dataKey={l.id}
            name={l.label}
            stroke={l.color}
            strokeWidth={l.kind === 'segment' ? 3 : 1.5}
            strokeOpacity={l.kind === 'segment' ? 1 : 0.7}
            strokeDasharray={l.kind === 'benchmark' ? '4 4' : undefined}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        ))}
        {/* Buy/sell dots: small and semi-transparent so they mark the date without shouting over the lines. */}
        {dots.map(({ m, y }) => (
          <ReferenceDot
            key={`${m.segmentId}-${m.date}`}
            x={m.date}
            y={y}
            ifOverflow="visible"
            shape={(p: { cx?: number; cy?: number }) => (
              <g
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  const box = wrapRef.current!.getBoundingClientRect();
                  // Placed beside the dot, kept inside the card (the popover is 288px wide).
                  setSelected({
                    marker: m,
                    left: Math.max(0, Math.min(e.clientX - box.left + 12, box.width - 296)),
                    top: Math.max(0, Math.min(e.clientY - box.top + 12, 140)),
                  });
                }}
              >
                <circle cx={p.cx} cy={p.cy} r={9} fill="transparent" />
                <circle
                  cx={p.cx}
                  cy={p.cy}
                  r={3.25}
                  fill={m.side === 'buy' ? '#22c55e' : '#ef4444'}
                  fillOpacity={0.9}
                  stroke={isDark ? '#0f172a' : '#ffffff'}
                  strokeWidth={1.25}
                />
              </g>
            )}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
    {selected && (
      <div className="absolute z-10" style={{ left: selected.left, top: selected.top }}>
        <TradePopover
          marker={selected.marker}
          segmentLabel={labelOf(selected.marker.segmentId)}
          priceNow={priceNow}
          brlPerUsdNow={brlPerUsdNow}
          walletNames={walletNames}
          onClose={() => setSelected(null)}
        />
      </div>
    )}
    </div>
  );
}
