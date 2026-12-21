import { UnplacedGoalRow } from './UnplacedGoalRow';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goals: RoadmapGoal[];
  selectedId: string | null;
  onClickGoal: (id: string) => void;
}

export function UnplacedGoalsSection({ goals, selectedId, onClickGoal }: Props) {
  if (goals.length === 0) return null;

  return (
    <div className="mt-10 pt-6 border-t border-dashed border-slate-200 dark:border-slate-800">
      <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t('roadmap.unplaced.title')}</h2>
      <p className="text-xs text-slate-500 dark:text-slate-450 mb-3">{t('roadmap.unplaced.hint')}</p>
      <div className="space-y-2">
        {goals.map((g) => (
          <UnplacedGoalRow key={g.id} goal={g} selected={g.id === selectedId} onClick={() => onClickGoal(g.id)} />
        ))}
      </div>
    </div>
  );
}
