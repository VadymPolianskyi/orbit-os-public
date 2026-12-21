import type { ReactNode } from 'react';
import { useTooltipSurface } from '../../hooks/useTooltipSurface';

/** Wrapper for hand-written tooltips (title + free-form body) so they match the standard ones. */
export function TooltipBox({ title, children, minWidth }: { title?: ReactNode; children: ReactNode; minWidth?: number }) {
  const { style, className } = useTooltipSurface();
  return (
    <div className={className} style={{ ...style, minWidth }}>
      {title !== undefined && <div className="font-semibold mb-1">{title}</div>}
      {children}
    </div>
  );
}

interface Entry {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown> & { fill?: string };
}

/**
 * Standard chart popup: title, then one row per series with a colour swatch,
 * name and value. `format` may return just the value text, or `[value, name]`
 * to rename the row (the same contract as Recharts' own `formatter`).
 * `order`: `stack` lists top-of-chart first and drops zero rows (stacked
 * charts), `value` sorts highest first and keeps negatives, `asis` keeps the
 * series order and drops rows with no value.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  format,
  labelFormat,
  order = 'asis',
  note,
}: {
  active?: boolean;
  payload?: Entry[];
  label?: string | number;
  format: (value: number, name: string, entry: Entry) => string | [string, string];
  labelFormat?: (label: string | number) => ReactNode;
  order?: 'stack' | 'value' | 'asis';
  note?: string;
}) {
  const { style, className } = useTooltipSurface();
  if (!active || !payload || payload.length === 0) return null;
  let rows = payload.filter((p) => p.value !== undefined && p.value !== null && !Number.isNaN(Number(p.value)));
  if (order === 'stack') rows = [...rows].reverse().filter((p) => Number(p.value) > 0);
  if (order === 'value') rows = [...rows].sort((a, b) => Number(b.value) - Number(a.value));
  if (rows.length === 0) return null;
  const title = label !== undefined && label !== '' ? (labelFormat ? labelFormat(label) : label) : null;
  return (
    <div className={className} style={style}>
      {title !== null && <div className="font-semibold mb-1">{title}</div>}
      {rows.map((p, i) => {
        const raw = format(Number(p.value), String(p.name ?? ''), p);
        const [value, name] = Array.isArray(raw) ? raw : [raw, String(p.name ?? '')];
        return (
          <div key={`${p.name}-${i}`} className="flex items-center gap-2 leading-5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color ?? p.payload?.fill }} />
            <span className="flex-1">{name}</span>
            <span className="tabular-nums font-medium">{value}</span>
          </div>
        );
      })}
      {note && <div className="mt-1 pt-1 text-[10px] opacity-70 border-t border-slate-400/30">{note}</div>}
    </div>
  );
}
