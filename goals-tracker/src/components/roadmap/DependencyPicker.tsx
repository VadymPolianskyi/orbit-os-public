import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { DependencyOption } from '../../utils/dependencies';
import { t } from '../../i18n';

interface Props {
  options: DependencyOption[]; // what may be picked — already filtered so no loop can form
  value: string[];
  onChange: (ids: string[]) => void;
  emptyText?: string;
}

const dot = (status: string) =>
  status === 'completed' ? 'bg-green-500 border-green-500' : status === 'in-progress' ? 'bg-white dark:bg-slate-900 border-violet-500' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600';

/**
 * Edit a list of dependencies: chips for the current ones (× to drop) and a
 * searchable checklist of everything that can be picked.
 */
export function DependencyPicker({ options, value, onChange, emptyText = t('roadmap.deps.nothingElse') }: Props) {
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const selected = value.map((id) => byId.get(id)).filter((o) => o !== undefined);
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.title.toLowerCase().includes(q)) : options;

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  if (options.length === 0) return <p className="text-sm text-slate-500 dark:text-slate-450">{emptyText}</p>;

  return (
    <div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selected.map((o) => (
            <span key={o.id} className="flex items-center gap-1 text-xs pl-2 pr-1 py-1 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-300">
              {o.icon} {o.title}
              <button type="button" onClick={() => toggle(o.id)} title={t('roadmap.remove')} className="p-0.5 rounded-full hover:bg-violet-100 hover:dark:bg-violet-400/20">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      {options.length > 5 && (
        <div className="relative mb-1.5">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} // Enter must not submit the surrounding form
            placeholder={t('roadmap.searchPh')}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg pl-8 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
      )}
      <ul className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
        {shown.length === 0 && <li className="px-3 py-2 text-sm text-slate-500 dark:text-slate-450">{t('roadmap.noMatches')}</li>}
        {shown.map((o) => (
          <li key={o.id}>
            <label className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/60">
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} className="w-4 h-4 accent-violet-500 flex-shrink-0" />
              <span className={`w-3 h-3 rounded-full border-2 flex-shrink-0 ${dot(o.status)}`} />
              <span className="flex-1 min-w-0 truncate text-sm text-slate-700 dark:text-slate-200">
                {o.icon} {o.title}
              </span>
              {o.hint && <span className="text-[10px] text-slate-500 dark:text-slate-450 flex-shrink-0">{o.hint}</span>}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
