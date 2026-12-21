import { X } from 'lucide-react';
import { formatBRL } from '../../../utils/formatters';
import type { SubcategoryRow } from '../../../selectors/categoryDeepDiveSelectors';
import { stackOpacity, MAX_STACKS } from './stackStyle';
import { t } from '../../../i18n';

interface Props {
  rows: SubcategoryRow[];
  color: string;
  subName: (subKey: string) => string;
  selected: string | null;
  onSelect: (subKey: string | null) => void;
}

function MiniBars({ points, color, opacity }: { points: number[]; color: string; opacity: number }) {
  const max = Math.max(1, ...points);
  return (
    <div className="flex items-end gap-px h-5 w-14 flex-shrink-0" aria-hidden="true">
      {points.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-[1px]"
          style={{ height: `${Math.max(6, (v / max) * 100)}%`, backgroundColor: color, opacity: i === points.length - 1 ? opacity : opacity * 0.4 }}
        />
      ))}
    </div>
  );
}

/**
 * Subcategories over the whole window, biggest first. The swatch matches the
 * stack in the chart; clicking one filters the whole page to it.
 */
export function SubcategoryPanel({ rows, color, subName, selected, onSelect }: Props) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-slate-500 py-4">{t('insights.noneInPeriod')}</p>;
  }
  return (
    <div className="space-y-1">
      {rows.map((r, i) => {
        const op = i < MAX_STACKS ? stackOpacity(i) : 0.2;
        const diff = r.current - r.priorAverage;
        const notable = r.priorAverage > 0 && Math.abs(diff) > r.priorAverage * 0.15;
        const isSel = selected === r.subKey;
        return (
          <button
            key={r.subKey || 'none'}
            onClick={() => onSelect(isSel ? null : r.subKey)}
            className={`w-full text-left rounded-lg px-2.5 py-2 transition-colors ${
              isSel ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'
            } ${selected && !isSel ? 'opacity-50' : ''}`}
          >
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: color, opacity: op }} />
              <span className="text-sm text-slate-700 dark:text-slate-200 truncate flex-1 min-w-0">{subName(r.subKey)}</span>
              {isSel && <X size={12} className="text-slate-400 flex-shrink-0" />}
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 tabular-nums flex-shrink-0">{formatBRL(r.total)}</span>
            </div>
            <div className="flex items-center gap-2 mt-1 pl-[18px]">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{Math.round(r.share * 100)}%</span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate flex-1 min-w-0">
                {t('insights.sub.inMonth', { amount: formatBRL(r.current) })}
                {notable && (
                  <span
                    className={diff > 0 ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}
                    title={t(diff > 0 ? 'insights.sub.above' : 'insights.sub.below', { amount: formatBRL(r.priorAverage) })}
                  >
                    {' '}{diff > 0 ? '↑' : '↓'}{Math.round(Math.abs(diff / r.priorAverage) * 100)}%
                  </span>
                )}
              </span>
              <MiniBars points={r.points} color={color} opacity={Math.max(op, 0.45)} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
