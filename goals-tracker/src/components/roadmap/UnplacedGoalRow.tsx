import { ChevronRight } from 'lucide-react';
import { PathMenu } from './PathMenu';
import { DueDateBadge } from './DueDateBadge';
import { ImportanceBadge } from './ImportanceBadge';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goal: RoadmapGoal;
  selected: boolean;
  onClick: () => void;
}

export function UnplacedGoalRow({ goal, selected, onClick }: Props) {
  return (
    <div
      onClick={onClick}
      title={selected ? t('roadmap.clickAgain') : t('roadmap.clickPreview')}
      className={`flex items-center gap-2.5 px-4 py-3 bg-white dark:bg-slate-900 border rounded-xl cursor-pointer select-none transition-colors ${
        selected ? 'border-violet-500 ring-2 ring-violet-300/40 dark:ring-violet-400/20' : 'border-slate-100 dark:border-slate-800 hover:border-violet-200 hover:dark:border-violet-500/40'
      }`}
    >
      <span className="text-lg flex-shrink-0">{goal.icon ?? '🎯'}</span>
      <span className="flex-1 min-w-0 text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{goal.title}</span>
      <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
        <ImportanceBadge importance={goal.importance} />
        {goal.status !== 'completed' && <DueDateBadge dueDate={goal.targetDate} />}
        {goal.tags?.slice(0, 2).map((t) => (
          <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400">
            {t}
          </span>
        ))}
      </div>
      {goal.subGoals.length > 0 && (
        <span className="text-[11px] text-slate-500 dark:text-slate-450 flex-shrink-0">
          {t('roadmap.subShort', { count: goal.subGoals.length })} · {goal.progress}%
        </span>
      )}
      <PathMenu goal={goal} variant="compact" />
      <ChevronRight size={16} className="flex-shrink-0 text-slate-500 dark:text-slate-450" />
    </div>
  );
}
