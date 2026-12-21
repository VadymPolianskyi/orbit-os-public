import { useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { formatBRL } from '../../../utils/formatters';
import type { NameRow } from '../../../selectors/categoryDeepDiveSelectors';
import { t } from '../../../i18n';

interface Props {
  rows: NameRow[];
  monthsCount: number;
  selected: string | null;
  onSelect: (nameKey: string | null) => void;
}

type SortKey = 'total' | 'current' | 'count' | 'averageTicket';
const LIMIT = 10;

/** "Por nome" — where exactly the money goes: one row per normalized name. */
export function NameTable({ rows, monthsCount, selected, onSelect }: Props) {
  const [sort, setSort] = useState<SortKey>('total');
  const [showAll, setShowAll] = useState(false);
  const sorted = [...rows].sort((a, b) => b[sort] - a[sort]);
  const visible = showAll ? sorted : sorted.slice(0, LIMIT);

  const th = (key: SortKey, label: string) => (
    <th className="px-3 py-2 text-right font-medium">
      <button
        onClick={() => setSort(key)}
        className={`inline-flex items-center gap-0.5 transition-colors ${sort === key ? 'text-slate-700 dark:text-slate-200' : 'hover:text-slate-600 hover:dark:text-slate-300'}`}
      >
        {label}
        {sort === key && <ArrowDown size={11} />}
      </button>
    </th>
  );

  if (rows.length === 0) {
    return <p className="px-5 py-6 text-sm text-slate-400 dark:text-slate-500">{t('insights.noneInPeriod')}</p>;
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="px-5 py-2 text-left font-medium">{t('budgetA.md.colName')}</th>
              {th('current', t('insights.names.thisMonth'))}
              {th('total', t('budgetA.year.total'))}
              {th('count', t('insights.names.count'))}
              {th('averageTicket', t('insights.names.avgTicket'))}
              <th className="px-5 py-2 text-right font-medium">{t('insights.names.freq')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const isSel = selected === r.nameKey;
              return (
                <tr
                  key={r.nameKey}
                  onClick={() => onSelect(isSel ? null : r.nameKey)}
                  className={`cursor-pointer border-b border-slate-50 dark:border-slate-800/60 last:border-0 transition-colors ${
                    isSel ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'
                  }`}
                >
                  <td className="px-5 py-2 text-slate-700 dark:text-slate-200 max-w-[220px] truncate">{r.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {r.current > 0 ? formatBRL(r.current) : <span className="text-slate-300 dark:text-slate-600">—</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-800 dark:text-slate-100">{formatBRL(r.total)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400">{r.count}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400">{formatBRL(r.averageTicket)}</td>
                  <td className="px-5 py-2 text-right">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      <span className="w-12 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <span className="block h-full bg-slate-400 dark:bg-slate-500" style={{ width: `${(r.monthsPresent / monthsCount) * 100}%` }} />
                      </span>
                      {r.monthsPresent}/{monthsCount}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > LIMIT && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="px-5 py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 transition-colors"
        >
          {showAll ? t('insights.names.less') : t('insights.names.all', { n: rows.length })}
        </button>
      )}
    </div>
  );
}
