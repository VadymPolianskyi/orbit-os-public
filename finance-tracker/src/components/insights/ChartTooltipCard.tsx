import type { ReactNode } from 'react';

export interface TooltipRow {
  label: ReactNode;
  value: ReactNode;
  swatch?: string;
  emphasis?: boolean;
  tone?: 'positive' | 'negative' | 'muted';
}

/**
 * The one tooltip look for the Anual tab: a title, then label/value rows.
 * Values sit in text ink; a small swatch beside the label carries identity, so
 * a row is readable without matching colours.
 */
export function ChartTooltipCard({ title, rows, footer }: { title: ReactNode; rows: TooltipRow[]; footer?: ReactNode }) {
  return (
    <div className="min-w-[200px] max-w-[280px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg px-3 py-2.5 text-xs backdrop-blur-sm">
      <div className="font-semibold text-slate-800 dark:text-slate-100 mb-1.5">{title}</div>
      <div className="space-y-1">
        {rows.map((r, i) => (
          <div key={i} className={`flex items-center justify-between gap-4 ${r.emphasis ? 'font-semibold' : ''}`}>
            <span className="flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-300">
              {r.swatch && <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: r.swatch }} />}
              <span className="truncate">{r.label}</span>
            </span>
            <span
              className={`tabular-nums whitespace-nowrap ${
                r.tone === 'positive'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : r.tone === 'negative'
                  ? 'text-rose-600 dark:text-rose-400'
                  : r.tone === 'muted'
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {r.value}
            </span>
          </div>
        ))}
      </div>
      {footer && <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500">{footer}</div>}
    </div>
  );
}
