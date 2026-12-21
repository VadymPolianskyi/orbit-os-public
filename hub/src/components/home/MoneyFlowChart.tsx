import { useId, useState } from 'react';
import type { FlowNode, MoneyFlow } from '../../utils/home';
import { t } from '../../i18n';
import { formatBRL, spreadLabels } from '../../utils/home';

const W = 640;
const ROW_GAP = 8;
const NODE_W = 10;
const LEFT_X = 128; // income bar
const RIGHT_X = 400; // destination bars; labels to their right

function nodeColor(n: FlowNode): string {
  if (n.kind === 'savings') return 'var(--series-3)';
  if (n.kind === 'caixinha') return 'var(--series-4)';
  if (n.kind === 'left') return 'var(--status-good)';
  if (n.kind === 'other') return 'var(--chart-muted)';
  return n.color ?? 'var(--series-1)';
}

/**
 * Two-column flow (a small Sankey): the money received this month on the left, a band to each place it goes on
 * the right, band thickness = amount. Hover a band or a row to isolate it.
 */
export function MoneyFlowChart({ flow }: { flow: MoneyFlow }) {
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<string | null>(null);
  const n = flow.nodes.length;
  const H = Math.max(200, n * 36);
  const total = Math.max(flow.income, flow.out, 1);
  const scale = (H - ROW_GAP * Math.max(0, n - 1)) / total;

  const incomeH = flow.income * scale;
  const bands: { node: FlowNode; h: number; ly: number; ry: number }[] = [];
  for (let i = 0, ly = 0, ry = 0; i < flow.nodes.length; i++) {
    const h = Math.max(2, flow.nodes[i].value * scale);
    bands.push({ node: flow.nodes[i], h, ly, ry });
    ly += h;
    ry += h + ROW_GAP;
  }
  const mid = (LEFT_X + NODE_W + RIGHT_X) / 2;
  const labelY = spreadLabels(bands.map((b) => b.ry + b.h / 2), 9, H - 7, 22);

  return (
    <div className="w-full">
      <MoneyFlowList flow={flow} />
      {flow.hasUnplanned && <UnplannedLegend />}
      <svg viewBox={`0 0 ${W} ${H}`} className="hidden sm:block w-full h-auto overflow-visible" role="img" aria-label={t('flow.aria')}>
        <defs>
          {bands.map(({ node }) => (
            <pattern key={node.id} id={`${uid}-${node.id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="3" height="6" fill={nodeColor(node)} />
            </pattern>
          ))}
        </defs>
        {/* Income */}
        <text x={LEFT_X - 12} y={Math.min(incomeH, H) / 2 - 6} textAnchor="end" className="fill-slate-500 dark:fill-slate-400" fontSize="12">
          {t('flow.received')}
        </text>
        <text x={LEFT_X - 12} y={Math.min(incomeH, H) / 2 + 12} textAnchor="end" className="fill-slate-800 dark:fill-slate-100" fontSize="14" fontWeight="700">
          {formatBRL(flow.income, { compact: true })}
        </text>
        {flow.fromCaixinha > 0 && (
          <text x={LEFT_X - 12} y={Math.min(incomeH, H) / 2 + 28} textAnchor="end" className="fill-slate-400 dark:fill-slate-500" fontSize="11">
            {t('flow.fromCaixinha', { amount: formatBRL(flow.fromCaixinha, { compact: true }) })}
          </text>
        )}
        <rect x={LEFT_X} y={0} width={NODE_W} height={Math.max(2, incomeH)} rx={3} className="fill-indigo-500 dark:fill-indigo-400" />
        {flow.overspend > 0 && (
          <rect x={LEFT_X} y={incomeH} width={NODE_W} height={Math.max(2, flow.overspend * scale)} rx={3} fill="var(--status-critical)" opacity={0.85}>
            <title>{t('flow.beyondTitle', { amount: formatBRL(flow.overspend) })}</title>
          </rect>
        )}

        {bands.map(({ node, h, ly, ry }, i) => {
          const color = nodeColor(node);
          const dim = hover !== null && hover !== node.id;
          const x0 = LEFT_X + NODE_W;
          const x1 = RIGHT_X;
          const band = (a: number, b: number) =>
            `M${x0},${ly + a} C${mid},${ly + a} ${mid},${ry + a} ${x1},${ry + a} L${x1},${ry + b} C${mid},${ry + b} ${mid},${ly + b} ${x0},${ly + b} Z`;
          // Ad-hoc ("avulso") spending is the striped lower part of a category's band.
          const uh = node.unplanned ? Math.min(h, (node.unplanned / node.value) * h) : 0;
          const bandOpacity = dim ? 0.08 : hover === node.id ? 0.45 : 0.22;
          const pct = flow.income > 0 ? Math.round((node.value / flow.income) * 100) : null;
          return (
            <g key={node.id} onMouseEnter={() => setHover(node.id)} onMouseLeave={() => setHover(null)} className="cursor-default">
              <path d={band(0, h - uh)} fill={color} opacity={bandOpacity} className="transition-opacity" />
              {uh > 0 && <path d={band(h - uh, h)} fill={`url(#${uid}-${node.id})`} opacity={bandOpacity * 1.6} className="transition-opacity" />}
              <rect x={RIGHT_X} y={ry} width={NODE_W} height={h - uh} rx={uh > 0 ? 0 : 3} fill={color} opacity={dim ? 0.35 : 1} />
              {uh > 0 && <rect x={RIGHT_X} y={ry + h - uh} width={NODE_W} height={uh} fill={`url(#${uid}-${node.id})`} opacity={dim ? 0.35 : 1} />}
              {/* generous hit target over the label */}
              <rect x={RIGHT_X} y={ry - ROW_GAP / 2} width={W - RIGHT_X} height={h + ROW_GAP} fill="transparent" />
              {Math.abs(labelY[i] - (ry + h / 2)) > 3 && (
                <path d={`M${RIGHT_X + NODE_W + 1},${ry + h / 2} L${RIGHT_X + NODE_W + 7},${labelY[i]}`} stroke={color} strokeWidth={1} fill="none" opacity={dim ? 0.3 : 0.8} />
              )}
              <text x={RIGHT_X + NODE_W + 10} y={labelY[i]} dominantBaseline="middle" fontSize="13" opacity={dim ? 0.45 : 1}>
                <tspan className="fill-slate-700 dark:fill-slate-200" fontWeight="600">
                  {node.label.length > 18 ? node.label.slice(0, 17) + '…' : node.label}
                </tspan>
                <tspan className="fill-slate-500 dark:fill-slate-400" dx="8">
                  {formatBRL(node.value, { compact: true })}
                  {pct != null ? ` · ${pct}%` : ''}
                </tspan>
              </text>
              <title>
                {node.label}: {formatBRL(node.value)}
                {pct != null ? t('flow.pctOfReceived', { pct }) : ''}
                {node.unplanned ? t('flow.plannedAdhoc', { planned: formatBRL(node.value - node.unplanned), adhoc: formatBRL(node.unplanned) }) : ''}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Phones: the same flow as rows with a bar each — the chart's text would be too small there. */
function MoneyFlowList({ flow }: { flow: MoneyFlow }) {
  const max = Math.max(...flow.nodes.map((n) => n.value), 1);
  return (
    <div className="sm:hidden space-y-3">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t('flow.receivedLine')} <span className="font-semibold text-slate-800 dark:text-slate-100">{formatBRL(flow.income)}</span>
        {flow.fromCaixinha > 0 && <span className="text-xs"> ({t('flow.fromCaixinha', { amount: formatBRL(flow.fromCaixinha) })})</span>}
      </p>
      <ul className="space-y-2.5">
        {flow.nodes.map((n) => (
          <li key={n.id} className="space-y-1">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0 self-center" style={{ background: nodeColor(n) }} />
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{n.label}</span>
              <span className="ml-auto text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                {formatBRL(n.value, { compact: true })}
                {flow.income > 0 ? ` · ${Math.round((n.value / flow.income) * 100)}%` : ''}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 flex overflow-hidden">
              <div className="h-full" style={{ width: `${((n.value - (n.unplanned ?? 0)) / max) * 100}%`, background: nodeColor(n) }} />
              {!!n.unplanned && <div className="h-full" style={{ width: `${(n.unplanned / max) * 100}%`, background: stripes(nodeColor(n)) }} />}
            </div>
          </li>
        ))}
      </ul>
      {flow.overspend > 0 && <p className="text-xs text-red-600 dark:text-red-400">{t('flow.overspend', { amount: formatBRL(flow.overspend) })}</p>}
    </div>
  );
}

function stripes(color: string): string {
  return `repeating-linear-gradient(135deg, ${color} 0 3px, transparent 3px 6px)`;
}

/** Solid = planned spending, striped = ad-hoc ("avulso"). */
function UnplannedLegend() {
  return (
    <div className="flex items-center justify-end gap-4 text-xs text-slate-500 dark:text-slate-400 mb-1 sm:mb-2">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-3 h-2.5 rounded-sm" style={{ background: 'var(--chart-muted)' }} /> {t('flow.planned')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-3 h-2.5 rounded-sm border border-slate-300 dark:border-slate-600" style={{ background: stripes('var(--chart-muted)') }} /> {t('flow.adhoc')}
      </span>
    </div>
  );
}
