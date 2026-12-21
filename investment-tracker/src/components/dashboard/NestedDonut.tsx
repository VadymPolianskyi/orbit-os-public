import { useEffect, useRef, useState } from 'react';
import { PieChart, Pie, Cell, Sector, Tooltip, ResponsiveContainer } from 'recharts';
import type { PieLabelRenderProps, PieSectorShapeProps } from 'recharts';
import { formatUSD, formatPercent } from '../../utils/formatters';
import { TooltipBox } from '../shared/ChartTooltip';
import { layoutDonutLabels, sliceMidAngles, type PlacedLabel } from '../../utils/donutLabels';
import { t } from '../../i18n';

export interface NestedParent {
  key: string;
  /** Full name (legend, tooltip). */
  label: string;
  /** Shorter name for the ring, when the label is too long to sit on a slice. */
  short?: string;
  color: string;
  value: number;
}

export interface NestedChild {
  parent: string;
  name: string;
  value: number;
}

interface Props {
  parents: NestedParent[];
  /** Ordered grouped by parent, in the same order as `parents`. */
  children: NestedChild[];
  /**
   * Size multiplier for the rings and the chart height (1 = the compact stock chart). A big one also puts the
   * legend under the chart in several columns, so a portfolio of thirty-odd coins has room for its labels.
   */
  scale?: number;
}

const RADIAN = Math.PI / 180;
// Sectors of one instrument share its hue and step down in opacity, so the outer
// ring reads as "pieces of the slice inside it" without needing a legend lookup.
const SECTOR_OPACITY = [1, 0.78, 0.6, 0.46, 0.34];

interface Node {
  name: string;
  value: number;
  fill: string;
  opacity: number;
  /** The instrument this slice is, or belongs to. */
  parent: string;
  parentValue: number;
  parentLabel: string;
  /** True for an outer-ring (sector) slice. */
  isSector: boolean;
}

// Radii of the two rings. The hovered instrument (and its sectors) reach GROW further.
const BASE_INNER = { from: 30, to: 76 };
const BASE_OUTER = { from: 82, to: 114 };
const BASE_GROW = 9;
// Without a hover, outer slices thinner than this go unlabelled (they'd collide);
// hovering their instrument labels every one of its sectors.
const BASE_MIN_OUTER_LABEL = 0.035;
const MIN_INNER_LABEL = 0.08;
/** Below this width the outer labels give way to the list under the ring. */
const COMPACT_WIDTH = 400;

function polar(cx: number, cy: number, r: number, midAngle: number) {
  return { x: cx + r * Math.cos(-midAngle * RADIAN), y: cy + r * Math.sin(-midAngle * RADIAN) };
}

/**
 * Two-ring donut: a group inside (instrument type, crypto category…), its members
 * outside, lined up with the slice they belong to. Percentages on both rings are
 * shares of the whole; the tooltip on a member also gives its share of its own
 * group. Shared by the stock "type & sector" chart and the crypto "category &
 * asset" chart — see the two thin wrappers below.
 */
export function NestedDonut({ parents, children, scale: requestedScale = 1 }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // On a phone the outer labels have no room beside the ring (the list under it names every slice), and the ring
  // itself shrinks to the card's width.
  const compact = box !== null && box.w < COMPACT_WIDTH;
  const scale = compact ? Math.min(requestedScale, (box.w / 2 - 8) / (BASE_OUTER.to + BASE_GROW)) : requestedScale;
  const INNER = { from: BASE_INNER.from * scale, to: BASE_INNER.to * scale };
  const OUTER = { from: BASE_OUTER.from * scale, to: BASE_OUTER.to * scale };
  const GROW = BASE_GROW * scale;
  // More room, so thinner outer slices can carry their own label.
  const MIN_OUTER_LABEL = BASE_MIN_OUTER_LABEL / Math.max(1, scale * 1.3);
  const big = scale > 1.2;
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const total = parents.reduce((s, i) => s + i.value, 0);
  if (total <= 0) {
    return <div className="h-56 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm">{t('dash.noData')}</div>;
  }
  const valueOf = new Map(parents.map((i) => [i.key, i.value]));
  const colorOf = new Map(parents.map((i) => [i.key, i.color]));
  const labelOf = new Map(parents.map((i) => [i.key, i.label]));

  const inner: Node[] = parents.map((i) => ({
    name: i.short ?? i.label,
    value: i.value,
    fill: i.color,
    opacity: 1,
    parent: i.key,
    parentValue: i.value,
    parentLabel: i.label,
    isSector: false,
  }));
  const seen = new Map<string, number>();
  const outer: Node[] = children.map((s) => {
    const n = seen.get(s.parent) ?? 0;
    seen.set(s.parent, n + 1);
    return {
      name: s.name,
      value: s.value,
      fill: colorOf.get(s.parent) ?? '#94a3b8',
      // Members of one group share its hue and step down in opacity; past the table's end they cycle
      // so neighbours stay distinguishable even in a group of thirty coins.
      opacity: SECTOR_OPACITY[n % SECTOR_OPACITY.length],
      parent: s.parent,
      parentValue: valueOf.get(s.parent) ?? 0,
      parentLabel: labelOf.get(s.parent) ?? s.parent,
      isSector: true,
    };
  });

  // One shape for both rings: a slice belonging to the hovered instrument grows,
  // everything else fades back so the hovered group stands out.
  const shapeFor = (nodes: Node[]) => (props: PieSectorShapeProps) => {
    const node = nodes[props.index];
    const active = hovered !== null && node?.parent === hovered;
    const faded = hovered !== null && !active;
    return (
      <Sector
        cx={props.cx}
        cy={props.cy}
        innerRadius={props.innerRadius}
        outerRadius={(props.outerRadius ?? 0) + (active ? GROW : 0)}
        startAngle={props.startAngle}
        endAngle={props.endAngle}
        fill={node?.fill ?? props.fill}
        fillOpacity={(node?.opacity ?? 1) * (faded ? 0.25 : 1)}
        stroke="none"
        style={{ transition: 'fill-opacity 120ms', cursor: 'default' }}
      />
    );
  };

  const innerLabel = (p: PieLabelRenderProps) => {
    const node = inner[p.index];
    if (!node || p.percent == null || p.percent < MIN_INNER_LABEL || p.midAngle == null) return null;
    const { x, y } = polar(Number(p.cx), Number(p.cy), (INNER.from + INNER.to) / 2 + (hovered === node.parent ? GROW / 2 : 0), p.midAngle);
    const faded = hovered !== null && hovered !== node.parent;
    return (
      <text x={x} y={y} fill="#fff" textAnchor="middle" fontSize={big ? 12 : 10} fontWeight={600} style={{ pointerEvents: 'none', opacity: faded ? 0.4 : 1 }}>
        <tspan x={x} dy="-0.35em">{node.name}</tspan>
        <tspan x={x} dy="1.15em" fontWeight={500}>{Math.round(p.percent * 100)}%</tspan>
      </text>
    );
  };

  // ── Outer labels ──────────────────────────────────────────────────────────
  // Drawn by this component rather than by Recharts' per-slice `label`, because placing each label at its own slice
  // makes the thin ones (a dozen coins under 1%) land on top of each other. Here every label joins a column on its
  // side of the ring, ordered by height and pushed apart until they clear, with a leader line from the slice.
  const mids = sliceMidAngles(outer.map((n) => n.value), 1);
  const placed: (PlacedLabel & { node: Node; percent: number })[] = [];
  if (box && !compact) {
    const items = outer.flatMap((node, i) => {
      const percent = node.value / total;
      const active = hovered !== null && node.parent === hovered;
      if (hovered !== null ? !active : percent < MIN_OUTER_LABEL) return [];
      return [{ key: `${node.parent}-${node.name}`, mid: mids[i], edge: OUTER.to + (active ? GROW : 0), node, percent }];
    });
    const laid = layoutDonutLabels(items, box, { gap: big ? 30 : 26, columnOffset: GROW + 42 });
    const byKey = new Map(items.map((it) => [it.key, it]));
    for (const l of laid) placed.push({ ...l, node: byKey.get(l.key)!.node, percent: byKey.get(l.key)!.percent });
  }

  return (
    <div className={`flex flex-col ${big ? '' : 'md:flex-row'} items-center gap-4`} onMouseLeave={() => setHovered(null)}>
      <div ref={wrapRef} className={`relative w-full ${big ? '' : 'md:w-3/5'}`} style={{ height: compact ? Math.round(2 * (OUTER.to + GROW) + 16) : Math.round(340 * scale) }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={inner}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={INNER.from}
              outerRadius={INNER.to}
              paddingAngle={1}
              isAnimationActive={false}
              shape={shapeFor(inner)}
              label={innerLabel}
              labelLine={false}
              onMouseEnter={(_, i) => setHovered(inner[i]?.parent ?? null)}
            >
              {inner.map((n) => <Cell key={n.name} fill={n.fill} />)}
            </Pie>
            <Pie
              data={outer}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={OUTER.from}
              outerRadius={OUTER.to}
              paddingAngle={1}
              isAnimationActive={false}
              shape={shapeFor(outer)}
              labelLine={false}
              onMouseEnter={(_, i) => setHovered(outer[i]?.parent ?? null)}
            >
              {outer.map((n) => <Cell key={`${n.parent}-${n.name}`} fill={n.fill} />)}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const node = payload?.[0]?.payload as Node | undefined;
                if (!active || !node) return null;
                return (
                  <TooltipBox title={node.name}>
                    <div className="tabular-nums">{formatUSD(node.value)} · {t('dash.ofTotal', { pct: formatPercent(node.value / total) })}</div>
                    {node.isSector && node.parentValue > 0 ? (
                      <div className="text-[11px] opacity-70 tabular-nums">
                        {t('dash.ofParent', { pct: formatPercent(node.value / node.parentValue), parent: node.parentLabel })}
                      </div>
                    ) : null}
                  </TooltipBox>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        {box && (
          <svg className="absolute inset-0 pointer-events-none" width={box.w} height={box.h}>
            {placed.map((l) => {
              const x = l.colX;
              const textX = x + (l.right ? 4 : -4);
              const active = hovered !== null && l.node.parent === hovered;
              return (
                <g key={`${l.node.parent}-${l.node.name}`}>
                  <polyline points={`${l.a.x},${l.a.y} ${l.b.x},${l.b.y} ${x},${l.y}`} fill="none" stroke={l.node.fill} strokeOpacity={0.8} strokeWidth={1} />
                  <text x={textX} y={l.y} textAnchor={l.right ? 'start' : 'end'} fontSize={big ? 12 : 11} className="fill-slate-600 dark:fill-slate-300">
                    <tspan x={textX} dy="-0.2em" fontWeight={active ? 700 : 500}>{l.node.name}</tspan>
                    <tspan x={textX} dy="1.2em" className="fill-slate-400 dark:fill-slate-500">{Math.round(l.percent * 1000) / 10}%</tspan>
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <ul className={`w-full text-xs ${big ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3' : 'md:w-2/5 space-y-3'}`}>
        {parents.map((i) => (
          <li
            key={i.key}
            onMouseEnter={() => setHovered(i.key)}
            className={`rounded-lg px-2 py-1.5 -mx-2 transition-opacity ${hovered !== null && hovered !== i.key ? 'opacity-40' : ''} ${hovered === i.key ? 'bg-slate-100 dark:bg-slate-800/70' : ''}`}
          >
            <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: i.color }} />
              <span className="flex-1">{i.label}</span>
              <span className="tabular-nums">{formatPercent(i.value / total)}</span>
            </div>
            <ul className="mt-1 ml-4 space-y-0.5">
              {outer.filter((n) => n.parent === i.key).map((n) => (
                <li key={n.name} className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: n.fill, opacity: n.opacity }} />
                  <span className="flex-1">{n.name}</span>
                  <span className="tabular-nums">{formatPercent(n.value / total)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
