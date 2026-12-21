import { Pencil } from 'lucide-react';
import type { NodeRef, RoadmapNode } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  node: RoadmapNode;
  onGoTo: (id: string) => void;
  onEdit: () => void;
}

function Ref({ goal, onGo, tone }: { goal: NodeRef; onGo: (id: string) => void; tone: 'dependency' | 'dependent' }) {
  const done = goal.status === 'completed';
  return (
    <button
      onClick={() => onGo(goal.id)}
      title={t('roadmap.goTo', { title: goal.title })}
      className={`flex items-center gap-1.5 text-xs pl-1.5 pr-2 py-1 rounded-full border transition-colors hover:border-violet-400 ${
        tone === 'dependency' && !done
          ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300'
          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
      }`}
    >
      <span
        className={`w-2.5 h-2.5 rounded-full border-2 flex-shrink-0 ${
          done ? 'bg-green-500 border-green-500' : goal.status === 'in-progress' ? 'border-violet-500' : 'border-slate-300 dark:border-slate-500'
        }`}
      />
      {goal.icon} {goal.title}
    </button>
  );
}

/** What a goal or sub-goal depends on (and what waits on it), with each one a click away. */
export function DependencySection({ node, onGoTo, onEdit }: Props) {
  const { dependencies, dependents, waitingOn } = node;

  return (
    <section className="mt-3">
      <div className="flex items-center gap-2 mb-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450">{t('roadmap.deps.title')}</h3>
        {waitingOn.length > 0 && (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400">
            {t('roadmap.deps.waitingOn', { count: waitingOn.length })}
          </span>
        )}
        <button
          onClick={onEdit}
          className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-450 hover:text-violet-500 transition-colors"
        >
          <Pencil size={11} /> {dependencies.length > 0 ? t('common.edit') : t('roadmap.add')}
        </button>
      </div>
      {dependencies.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {dependencies.map((d) => (
            <Ref key={d.id} goal={d} onGo={onGoTo} tone="dependency" />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-450">{t('roadmap.deps.none')}</p>
      )}
      {dependents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-450">{t('roadmap.deps.neededBy')}</span>
          {dependents.map((d) => (
            <Ref key={d.id} goal={d} onGo={onGoTo} tone="dependent" />
          ))}
        </div>
      )}
    </section>
  );
}
