import { useCallback, useEffect, useRef, useState } from 'react';
import { PieChart, Pie, Cell, Sector, Tooltip, ResponsiveContainer } from 'recharts';
import type { PieSectorShapeProps } from 'recharts';
import type { AssetDistributionPoint } from '../../selectors/portfolioSelectors';
import { formatUSD } from '../../utils/formatters';
import { ChartTooltip } from '../shared/ChartTooltip';
import { layoutDonutLabels, sliceMidAngles } from '../../utils/donutLabels';
import { t } from '../../i18n';

// No grey here: grey is reserved for the "Other" slice, so it can never be mistaken for an asset.
const PALETTE = ['#059669', '#3b82f6', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4', '#84cc16', '#ec4899', '#0ea5e9', '#f97316', '#8b5cf6', '#14b8a6'];
const OTHER_COLOR = '#64748b';

/**
 * A slice. `id` is only needed by callers that colour or navigate by
 * something other than the label — the wallet distribution passes the wallet
 * id so slices can borrow the wallet's own colour and link to its tab.
 */
export interface DistributionSlice extends AssetDistributionPoint {
  id?: string;
}

interface Props {
  data: DistributionSlice[];
  /**
   * Slice colour. Without it, slices take the generic palette in order —
   * fine for "by asset" and "by sector", where nothing else on screen has an
   * opinion about what colour a slice should be.
   */
  colorOf?: (slice: DistributionSlice, index: number) => string;
  /** Makes slices and legend entries clickable. */
  onSelect?: (slice: DistributionSlice) => void;
}

// How much further a hovered slice reaches than its neighbours.
const HOVER_GROWTH = 8;

/**
 * Sectors are drawn by hand rather than left to Recharts so a hovered one can
 * grow: `isActive` is set for whichever slice the pointer (or keyboard) has
 * activated, which is the same slice the tooltip is describing.
 */
function SliceShape(props: PieSectorShapeProps) {
  const { isActive, cx, cy, innerRadius, outerRadius, startAngle, endAngle, cornerRadius, fill, stroke, strokeWidth, style } = props;
  return (
    <Sector
      style={style}
      cx={cx}
      cy={cy}
      innerRadius={innerRadius}
      outerRadius={(outerRadius ?? 0) + (isActive ? HOVER_GROWTH : 0)}
      startAngle={startAngle}
      endAngle={endAngle}
      cornerRadius={cornerRadius}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

const CHART_HEIGHT = 320;
/** Below this card width the labels move from beside the ring to a list under it. */
const COMPACT_WIDTH = 400;
const COMPACT_HEIGHT = 230;

/** "Other" is the rest, not an asset — it is always the neutral grey, whatever its position. */
const isRest = (d: { symbol: string; members?: number }) => d.members !== undefined || d.symbol === 'Other';
const sliceColor = (d: DistributionSlice, i: number, colorOf?: Props['colorOf']) =>
  isRest(d) ? OTHER_COLOR : colorOf ? colorOf(d, i) : PALETTE[i % PALETTE.length];
/** Room reserved on each side of the ring for its labels ("ARB · 15.5% · $1,011"). */
const LABEL_ROOM = 112;

/**
 * Donut with every slice named right beside it — ticker, share and value on a leader line — instead of a legend
 * underneath that makes you match colours by eye. Labels are placed together (see `layoutDonutLabels`) so thin
 * neighbouring slices don't overprint each other.
 */
export function DistributionPieChart({ data, colorOf, onSelect }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleSliceClick = useCallback(
    (_: unknown, index: number) => {
      const slice = data[index];
      if (slice && onSelect) onSelect(slice);
    },
    [data, onSelect]
  );

  if (data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noData')}</div>;
  }

  const total = data.reduce((s, d) => s + d.value, 0);
  // Ring size follows the card: as large as fits between the two label columns and the top/bottom.
  // A phone has no room for label columns beside the ring: draw the ring full width and list the slices underneath.
  const compact = box !== null && box.w < COMPACT_WIDTH;
  const outerR = box
    ? compact
      ? Math.min(100, box.w / 2 - 16)
      : Math.max(48, Math.min(110, box.w / 2 - LABEL_ROOM, box.h / 2 - 24))
    : 90;
  const innerR = Math.round(outerR * 0.56);
  const narrow = box !== null && box.w < 420;
  const mids = sliceMidAngles(data.map((d) => d.value), 2);
  const placed = box && !compact
    ? layoutDonutLabels(
        data.map((_, i) => ({ key: String(i), mid: mids[i], edge: outerR })),
        box,
        { gap: narrow ? 26 : 28, columnOffset: 30 }
      )
    : [];
  const nameOf = (d: DistributionSlice) => (d.members ? `${d.symbol} (${d.members})` : d.symbol);

  return (
    <>
    <div ref={wrapRef} className="relative w-full" style={{ height: compact ? COMPACT_HEIGHT : CHART_HEIGHT }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={innerR}
            outerRadius={outerR}
            dataKey="value"
            nameKey="symbol"
            paddingAngle={2}
            isAnimationActive={false}
            shape={SliceShape}
            labelLine={false}
            onClick={onSelect ? handleSliceClick : undefined}
            style={onSelect ? { cursor: 'pointer' } : undefined}
          >
            {data.map((entry, i) => (
              <Cell key={entry.id ?? entry.symbol} fill={sliceColor(entry, i, colorOf)} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip format={(v) => formatUSD(v)} />} />
        </PieChart>
      </ResponsiveContainer>
      {box && (
        <svg className="absolute inset-0 pointer-events-none" width={box.w} height={box.h}>
          {placed.map((l) => {
            const d = data[Number(l.key)];
            const color = sliceColor(d, Number(l.key), colorOf);
            const textX = l.colX + (l.right ? 4 : -4);
            return (
              <g key={l.key}>
                <polyline points={`${l.a.x},${l.a.y} ${l.b.x},${l.b.y} ${l.colX},${l.y}`} fill="none" stroke={color} strokeOpacity={0.85} strokeWidth={1} />
                <text x={textX} y={l.y} textAnchor={l.right ? 'start' : 'end'} fontSize={11} className="fill-slate-600 dark:fill-slate-300">
                  <tspan x={textX} dy="-0.2em" fontWeight={600}>{nameOf(d)}</tspan>
                  <tspan x={textX} dy="1.2em" className="fill-slate-400 dark:fill-slate-500">
                    {Math.round((d.value / total) * 1000) / 10}%{narrow ? '' : ` · ${formatUSD(d.value)}`}
                  </tspan>
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
    {compact && (
      <ul className="mt-2 grid grid-cols-1 gap-y-1 text-xs">
        {data.map((d, i) => (
          <li key={d.id ?? d.symbol}>
            <button
              type="button"
              disabled={!onSelect}
              onClick={() => onSelect?.(d)}
              className="w-full flex items-center gap-2 text-left disabled:cursor-default"
            >
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: sliceColor(d, i, colorOf) }} />
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{nameOf(d)}</span>
              <span className="ml-auto tabular-nums text-slate-500 dark:text-slate-400">{Math.round((d.value / total) * 1000) / 10}%</span>
              <span className="w-20 text-right tabular-nums text-slate-400 dark:text-slate-500">{formatUSD(d.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    )}
    </>
  );
}
