import { useEffect, useMemo, useRef, useState } from 'react';
import { hierarchy, partition, type HierarchyRectangularNode } from 'd3-hierarchy';
import { arc as d3arc } from 'd3-shape';
import type { FlowNode } from '../../selectors/moneyFlowSelectors';
import { formatBRL, formatPercent } from '../../utils/formatters';
import { reducedMotion } from '../../hooks/useCountUp';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useChartTheme } from '../insights/chartTheme';
import './flow.css';
import { t } from '../../i18n';

type HNode = HierarchyRectangularNode<FlowNode>;
interface Box { x0: number; x1: number; y0: number; y1: number }

interface Props {
  /** Root of the tree to draw (e.g. Gastos or Gastos avulsos); rings are its descendants. */
  root: FlowNode;
  /** Re-runs the entry animation. Give the component `key={animKey}` too, so the zoom resets. */
  animKey: string;
}

const RINGS = 3;
const TAU = 2 * Math.PI;

function target(n: HNode, p: HNode): Box {
  const span = p.x1 - p.x0 || 1;
  return {
    x0: Math.max(0, Math.min(1, (n.x0 - p.x0) / span)) * TAU,
    x1: Math.max(0, Math.min(1, (n.x1 - p.x0) / span)) * TAU,
    y0: Math.max(0, n.y0 - p.depth),
    y1: Math.max(0, n.y1 - p.depth),
  };
}

/**
 * Zoomable sunburst: categoria → subcategoria → nome. Click a ring to zoom in,
 * the centre to zoom back out; the list beside it mirrors the focused level.
 */
export function SpendingSunburst({ root, animKey }: Props) {
  const ct = useChartTheme();
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(600);
  const [focusId, setFocusId] = useState<string>(root.id);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const tree = useMemo(() => {
    const h = hierarchy<FlowNode>(root, (d) => (d.kind === 'other' || d.kind === 'name' ? undefined : d.children))
      .sum((d) => (d.kind === 'other' || d.kind === 'name' || !d.children?.length ? d.value : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return partition<FlowNode>().size([1, h.height + 1])(h);
  }, [root]);

  const focus = tree.descendants().find((d) => d.data.id === focusId) ?? tree;

  // Tween every arc from where it is to where the focus puts it.
  const [boxes, setBoxes] = useState<Map<string, Box>>(new Map());
  const current = useRef<Map<string, Box>>(new Map());
  useEffect(() => {
    const goal = new Map<string, Box>();
    for (const d of tree.descendants()) goal.set(d.data.id, target(d, focus));
    const from = current.current;
    if (reducedMotion() || typeof requestAnimationFrame === 'undefined' || from.size === 0) {
      current.current = goal;
      setBoxes(goal);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 650);
      const e = 1 - Math.pow(1 - k, 3);
      const next = new Map<string, Box>();
      for (const [id, g] of goal) {
        const f = from.get(id) ?? { x0: g.x0, x1: g.x0, y0: g.y0, y1: g.y1 };
        next.set(id, { x0: f.x0 + (g.x0 - f.x0) * e, x1: f.x1 + (g.x1 - f.x1) * e, y0: f.y0 + (g.y0 - f.y0) * e, y1: f.y1 + (g.y1 - f.y1) * e });
      }
      current.current = next;
      setBoxes(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [tree, focus]);

  if ((tree.value ?? 0) <= 0) {
    return <div ref={wrapRef} className="h-48 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">{t('flow.nothing')}</div>;
  }

  const stacked = width < 520;
  const size = Math.min(stacked ? width : width * 0.55, 340);
  const radius = size / 2;
  const ring = radius / (RINGS + 1);
  const arcGen = d3arc<Box>()
    .startAngle((d) => d.x0)
    .endAngle((d) => d.x1)
    .padAngle((d) => Math.min((d.x1 - d.x0) / 2, 0.006))
    .padRadius(radius)
    .innerRadius((d) => d.y0 * ring)
    .outerRadius((d) => Math.max(d.y0 * ring, d.y1 * ring - 1.5))
    .cornerRadius(3);

  const hovered = hoverId ? tree.descendants().find((d) => d.data.id === hoverId) : null;
  const litIds = hovered ? new Set(hovered.ancestors().map((a) => a.data.id)) : null;
  const centre = hovered ?? focus;
  const children = focus.children ?? [];

  return (
    <div ref={wrapRef} className={`flex ${stacked ? 'flex-col' : 'flex-row'} items-center gap-5`}>
      <svg key={animKey} width={size} height={size} viewBox={`${-radius} ${-radius} ${size} ${size}`} className="flow-pop flex-shrink-0" role="img" aria-label={t('flow.ariaByCategory')}>
        <g onMouseLeave={() => setHoverId(null)}>
          {tree.descendants().slice(1).map((d) => {
            const b = boxes.get(d.data.id);
            if (!b || b.y0 < 1 || b.y1 > RINGS + 1 || b.x1 - b.x0 < 0.001) return null;
            const depth = Math.round(b.y0);
            const zoomable = !!d.children?.length;
            const on = !litIds || litIds.has(d.data.id);
            return (
              <path
                key={d.data.id}
                className="flow-arc"
                d={arcGen(b) ?? ''}
                fill={d.data.color}
                fillOpacity={(depth === 1 ? 0.95 : depth === 2 ? 0.7 : 0.48) * (on ? 1 : 0.35)}
                stroke={ct.isDark ? '#0f172a' : '#ffffff'}
                strokeWidth={1}
                style={{ cursor: zoomable ? 'pointer' : 'default' }}
                onMouseEnter={() => setHoverId(d.data.id)}
                onClick={() => zoomable && setFocusId(d.data.id)}
              />
            );
          })}
        </g>
        <circle
          r={ring - 2}
          fill={ct.isDark ? '#1e293b' : '#f8fafc'}
          style={{ cursor: focus.parent ? 'pointer' : 'default' }}
          onClick={() => focus.parent && setFocusId(focus.parent.data.id)}
        />
        <text textAnchor="middle" dy="-0.35em" fontSize={11} fill={ct.tick} pointerEvents="none">
          {truncate(centre.data.label, 16)}
        </text>
        <text textAnchor="middle" dy="1.0em" fontSize={14} fontWeight={700} fill={ct.isDark ? '#f1f5f9' : '#0f172a'} pointerEvents="none">
          {formatBRL(centre.value ?? 0).replace(/,\d\d$/, '')}
        </text>
        {focus.parent && !hovered && (
          <text textAnchor="middle" dy="2.6em" fontSize={10} fill={ct.tick} pointerEvents="none">
            {t('flow.back')}
          </text>
        )}
      </svg>

      <div className="flex-1 min-w-0 w-full">
        <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500 mb-2 flex-wrap">
          {focus.ancestors().reverse().map((a, i, arr) => (
            <span key={a.data.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFocusId(a.data.id)}
                className={i === arr.length - 1 ? 'font-semibold text-slate-700 dark:text-slate-200' : 'hover:underline'}
              >
                {truncate(a.data.label, 22)}
              </button>
              {i < arr.length - 1 && <span>›</span>}
            </span>
          ))}
        </div>
        <ul className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {children.slice(0, 12).map((c, i) => (
            <li key={c.data.id} className="flow-fade" style={{ animationDelay: `${i * 0.04}s` }}>
              <button
                type="button"
                onMouseEnter={() => setHoverId(c.data.id)}
                onMouseLeave={() => setHoverId(null)}
                onClick={() => c.children?.length && setFocusId(c.data.id)}
                className={`w-full text-left group ${c.children?.length ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: c.data.color }} />
                    <span className={`truncate ${c.children?.length ? 'group-hover:underline' : ''}`}>{c.data.label}</span>
                  </span>
                  <span className="tabular-nums text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {formatBRL(c.value ?? 0)} <span className="text-slate-400 dark:text-slate-500">{formatPercent(c.value ?? 0, focus.value ?? 0)}</span>
                  </span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700" style={{ width: `${((c.value ?? 0) / (focus.value || 1)) * 100}%`, backgroundColor: c.data.color }} />
                </div>
              </button>
            </li>
          ))}
          {children.length === 0 && <li className="text-xs text-slate-400 dark:text-slate-500">{t('flow.noDeeper')}</li>}
        </ul>
      </div>
    </div>
  );
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
