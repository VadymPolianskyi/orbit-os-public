import { Pencil, Plus } from 'lucide-react';
import type { GoalPath } from '../../types';
import { t } from '../../i18n';

interface Props {
  paths: GoalPath[];
  counts: Map<string, number>; // goals on each path
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onEdit: (path: GoalPath) => void;
  trailing?: React.ReactNode; // pushed to the right end of the row
}

/** One tab per roadmap path, plus "New path". The active tab carries a pencil to rename/delete it. */
export function PathTabs({ paths, counts, activeId, onSelect, onNew, onEdit, trailing }: Props) {
  return (
    <div role="tablist" aria-label={t('roadmap.path.tabs')} className="flex flex-wrap items-center gap-1.5">
      {paths.map((p) => {
        const active = p.id === activeId;
        return (
          <div
            key={p.id}
            className={`flex items-center rounded-lg border transition-colors ${
              active
                ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800'
            }`}
          >
            <button role="tab" aria-selected={active} onClick={() => onSelect(p.id)} className="px-3 py-1.5 text-sm font-medium">
              {p.icon && <span className="mr-1.5">{p.icon}</span>}
              {p.name}
              {(counts.get(p.id) ?? 0) > 0 && <span className="ml-1.5 text-xs opacity-60">{counts.get(p.id)}</span>}
            </button>
            {active && (
              <button onClick={() => onEdit(p)} title={t('roadmap.path.renameOrDelete')} aria-label={t('roadmap.path.renameOrDelete')} className="py-2 pr-2.5 pl-1 text-violet-400 hover:text-violet-600">
                <Pencil size={12} />
              </button>
            )}
          </div>
        );
      })}
      <button
        onClick={onNew}
        className="flex items-center gap-1 px-2.5 py-1.5 text-sm text-slate-500 dark:text-slate-450 hover:text-violet-500 rounded-lg transition-colors"
      >
        <Plus size={14} /> {t('roadmap.path.newShort')}
      </button>
      {trailing && <div className="ml-auto flex items-center">{trailing}</div>}
    </div>
  );
}
