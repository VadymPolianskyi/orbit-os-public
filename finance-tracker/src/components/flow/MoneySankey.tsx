import { useMemo, useState, type MouseEvent } from 'react';
import { sankey, sankeyLeft, sankeyLinkHorizontal, type SankeyNode } from 'd3-sankey';
import type { FlowNode } from '../../selectors/moneyFlowSelectors';
import { formatBRL, formatPercent } from '../../utils/formatters';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useChartTheme } from '../insights/chartTheme';
import { ChartTooltipCard } from '../insights/ChartTooltipCard';
import './flow.css';
import { t } from '../../i18n';

interface NodeExtra {
  id: string;
  flow: FlowNode;
  column: number;
  order: number;
  parentLabel?: string;
}
interface LinkExtra {
  id: string;
}
type SNode = SankeyNode<NodeExtra, LinkExtra>;

interface Props {
  /** Left column; empty or a single inflow equal to the root means the root is the left column. */
  inflows: FlowNode[];
  root: FlowNode;
  /** Levels below the root to draw. */
  depth: number;
  /** Changes re-run the entry animation (e.g. period + basis). */
  animKey: string;
  /** Denominator for "% do total" in the tooltip. */
  total?: number;
  totalLabel?: string;
  /** Nodes that open a focused view when clicked. */
  canFocus?: (node: FlowNode) => boolean;
  onFocus?: (node: FlowNode) => void;
  emptyText?: string;
}

const NODE_W = 12;
const ROW = 26; // vertical room per node in the busiest column
const LINK_STAGGER = 0.35; // s between columns

function buildGraph(inflows: FlowNode[], root: FlowNode, depth: number) {
  const nodes: NodeExtra[] = [];
  const links: { source: string; target: string; value: number; id: string }[] = [];
  let order = 0;
  const rootIsInflow = inflows.length === 0 || (inflows.length === 1 && inflows[0].value === root.value);
  const rootFlow = rootIsInflow && inflows.length === 1 ? { ...root, label: inflows[0].label, color: inflows[0].color } : root;
  const offset = rootIsInflow ? 0 : 1;

  if (!rootIsInflow) {
    for (const f of inflows) {
      nodes.push({ id: f.id, flow: f, column: 0, order: order++ });
      links.push({ source: f.id, target: root.id, value: f.value, id: `${f.id}→${root.id}` });
    }
  }
  const walk = (n: FlowNode, level: number, parentLabel?: string) => {
    nodes.push({ id: n.id, flow: n, column: level + offset, order: order++, parentLabel });
    if (level >= depth || n.kind === 'other') return;
    for (const c of n.children ?? []) {
      if (c.value <= 0) continue;
      links.push({ source: n.id, target: c.id, value: c.value, id: `${n.id}→${c.id}` });
      walk(c, level + 1, n.kind === 'root' ? undefined : n.label);
    }
  };
  walk(rootFlow, 0);
  const columns = depth + offset + 1;
  const perColumn = new Array(columns).fill(0);
  for (const n of nodes) perColumn[n.column]++;
  return { nodes, links, columns, busiest: Math.max(...perColumn) };
}

export function MoneySankey({ inflows, root, depth, animKey, total, totalLabel, canFocus, onFocus, emptyText }: Props) {
  const pctTotalLabel = totalLabel ?? t('flow.pctOfInflows');
  const empty = emptyText ?? t('flow.nothing');
  const theme = useChartTheme();
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ kind: 'node' | 'link'; id: string } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);

  const narrow = width < 640;
  const effDepth = Math.max(1, narrow ? depth - 1 : depth);

  const layout = useMemo(() => {
    if (root.value <= 0) return null;
    const g = buildGraph(inflows, root, effDepth);
    const height = Math.max(300, Math.min(900, g.busiest * ROW + 40));
    const labelRoom = narrow ? 90 : 150;
    const gen = sankey<NodeExtra, LinkExtra>()
      .nodeId((d) => d.id)
      .nodeAlign(sankeyLeft)
      .nodeWidth(NODE_W)
      .nodePadding(Math.max(6, Math.min(18, (height - 40) / g.busiest / 3)))
      .nodeSort((a, b) => a.order - b.order)
      .linkSort((a, b) => (a.target as SNode).order - (b.target as SNode).order || (a.source as SNode).order - (b.source as SNode).order)
      .extent([[1, 8], [Math.max(200, width - labelRoom), height - 8]]);
    const graph = gen({ nodes: g.nodes.map((n) => ({ ...n })), links: g.links.map((l) => ({ ...l })) });
    return { ...graph, height, columns: g.columns };
  }, [inflows, root, effDepth, width, narrow]);

  // Highlight the full path through the hovered node/link.
  const lit = useMemo(() => {
    if (!hover || !layout) return null;
    const nodes = new Set<string>();
    const links = new Set<string>();
    const up = (n: SNode) => {
      nodes.add(n.id);
      for (const l of n.targetLinks ?? []) { links.add(l.id); up(l.source as SNode); }
    };
    const down = (n: SNode) => {
      nodes.add(n.id);
      for (const l of n.sourceLinks ?? []) { links.add(l.id); down(l.target as SNode); }
    };
    if (hover.kind === 'node') {
      const n = layout.nodes.find((x) => x.id === hover.id);
      if (n) { up(n); down(n); }
    } else {
      const l = layout.links.find((x) => x.id === hover.id);
      if (l) { links.add(l.id); up(l.source as SNode); down(l.target as SNode); }
    }
    return { nodes, links };
  }, [hover, layout]);

  if (!layout) {
    return (
      <div ref={wrapRef} className="h-48 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">
        {empty}
      </div>
    );
  }

  const path = sankeyLinkHorizontal<NodeExtra, LinkExtra>();
  const denom = total ?? layout.nodes.reduce((m, n) => Math.max(m, n.value ?? 0), 0);
  const halo = theme.isDark ? '#0f172a' : '#ffffff';
  const ink = theme.isDark ? '#e2e8f0' : '#1e293b';
  const sub = theme.isDark ? '#94a3b8' : '#64748b';

  const move = (e: MouseEvent) => {
    const box = wrapRef.current?.getBoundingClientRect();
    if (box) setTip({ x: e.clientX - box.left, y: e.clientY - box.top });
  };
  const leave = () => { setHover(null); setTip(null); };

  const hoveredNode = hover?.kind === 'node' ? layout.nodes.find((n) => n.id === hover.id) : undefined;
  const hoveredLink = hover?.kind === 'link' ? layout.links.find((l) => l.id === hover.id) : undefined;

  return (
    <div ref={wrapRef} className="relative w-full" onMouseLeave={leave}>
      <svg key={animKey} width={width} height={layout.height} className="block overflow-visible" role="img" aria-label={t('flow.ariaFlow')}>
        <defs>
          {layout.links.map((l, i) => {
            const s = l.source as SNode;
            const t = l.target as SNode;
            return (
              <linearGradient key={l.id} id={`flow-g-${i}`} gradientUnits="userSpaceOnUse" x1={s.x1} x2={t.x0}>
                <stop offset="0%" stopColor={s.flow.color} />
                <stop offset="100%" stopColor={t.flow.color} />
              </linearGradient>
            );
          })}
        </defs>

        <g fill="none">
          {layout.links.map((l, i) => {
            const s = l.source as SNode;
            const d = path(l) ?? '';
            const on = !lit || lit.links.has(l.id);
            const w = Math.max(1, l.width ?? 1);
            return (
              <g key={l.id}>
                <path
                  className="flow-link"
                  d={d}
                  pathLength={1}
                  stroke={`url(#flow-g-${i})`}
                  strokeWidth={w}
                  strokeOpacity={on ? (lit ? 0.7 : 0.42) : 0.07}
                  style={{ animationDelay: `${s.column * LINK_STAGGER}s`, cursor: 'pointer' }}
                  onMouseEnter={() => setHover({ kind: 'link', id: l.id })}
                  onMouseMove={move}
                />
                {w >= 2 && (
                  <path
                    className="flow-stream"
                    d={d}
                    pathLength={1}
                    stroke="#ffffff"
                    strokeWidth={Math.max(1.5, Math.min(w * 0.55, 10))}
                    opacity={on ? (theme.isDark ? 0.18 : 0.45) : 0}
                    style={{ animationDelay: `${(i % 7) * -0.37}s` }}
                  />
                )}
              </g>
            );
          })}
        </g>

        <g>
          {layout.nodes.map((n) => {
            const x0 = n.x0 ?? 0, x1 = n.x1 ?? 0, y0 = n.y0 ?? 0, y1 = n.y1 ?? 0;
            const h = Math.max(1, y1 - y0);
            const on = !lit || lit.nodes.has(n.id);
            const focusable = !!onFocus && !!canFocus?.(n.flow);
            const tx = x1 + 6;
            const showLabel = h >= 6 || (lit?.nodes.has(n.id) ?? false);
            const showAmount = h >= 22 || (hover?.kind === 'node' && hover.id === n.id);
            const delay = n.column * LINK_STAGGER;
            return (
              <g
                key={n.id}
                onMouseEnter={() => setHover({ kind: 'node', id: n.id })}
                onMouseMove={move}
                onClick={focusable ? () => onFocus?.(n.flow) : undefined}
                style={{ cursor: focusable ? 'pointer' : 'default' }}
              >
                <rect
                  className="flow-node"
                  x={x0}
                  y={y0}
                  width={x1 - x0}
                  height={h}
                  rx={3}
                  fill={n.flow.color}
                  opacity={on ? 1 : 0.25}
                  style={{ animationDelay: `${delay}s` }}
                />
                {showLabel && (
                  <text
                    className="flow-label"
                    x={tx}
                    y={(y0 + y1) / 2}
                    dy={showAmount ? '-0.2em' : '0.35em'}
                    textAnchor="start"
                    fontSize={12}
                    fontWeight={n.column <= 1 ? 600 : 500}
                    fill={ink}
                    stroke={halo}
                    strokeWidth={3}
                    opacity={on ? 1 : 0.3}
                    style={{ animationDelay: `${delay + 0.3}s`, textDecoration: focusable ? 'underline dotted' : undefined }}
                  >
                    {truncate(n.flow.label, narrow ? 14 : 26)}
                    {showAmount && (
                      <tspan x={tx} dy="1.25em" fontSize={11} fontWeight={500} fill={sub}>
                        {formatBRL(n.value ?? 0)} · {formatPercent(n.value ?? 0, denom)}
                      </tspan>
                    )}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {tip && (hoveredNode || hoveredLink) && (
        <div
          className="pointer-events-none absolute z-10"
          style={{ left: Math.min(tip.x + 14, width - 250), top: tip.y + 14 }}
        >
          {hoveredNode && (
            <ChartTooltipCard
              title={hoveredNode.flow.label}
              rows={[
                { label: t('flow.value'), value: formatBRL(hoveredNode.value ?? 0), swatch: hoveredNode.flow.color, emphasis: true },
                { label: pctTotalLabel, value: formatPercent(hoveredNode.value ?? 0, denom), tone: 'muted' },
                ...((hoveredNode.targetLinks ?? []).length === 1
                  ? [{ label: t('flow.pctOf', { name: (hoveredNode.targetLinks![0].source as SNode).flow.label }), value: formatPercent(hoveredNode.value ?? 0, (hoveredNode.targetLinks![0].source as SNode).value ?? 0), tone: 'muted' as const }]
                  : []),
                ...((hoveredNode.flow.kind === 'other' ? hoveredNode.flow.children ?? [] : []).slice(0, 6).map((c) => ({ label: c.label, value: formatBRL(c.value) }))),
              ]}
              footer={canFocus?.(hoveredNode.flow) && onFocus ? t('flow.clickDetail') : undefined}
            />
          )}
          {hoveredLink && (
            <ChartTooltipCard
              title={`${(hoveredLink.source as SNode).flow.label} → ${(hoveredLink.target as SNode).flow.label}`}
              rows={[
                { label: t('flow.value'), value: formatBRL(hoveredLink.value), swatch: (hoveredLink.target as SNode).flow.color, emphasis: true },
                { label: t('flow.pctOf', { name: (hoveredLink.source as SNode).flow.label }), value: formatPercent(hoveredLink.value, (hoveredLink.source as SNode).value ?? 0), tone: 'muted' },
                { label: pctTotalLabel, value: formatPercent(hoveredLink.value, denom), tone: 'muted' },
              ]}
            />
          )}
        </div>
      )}
    </div>
  );
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
