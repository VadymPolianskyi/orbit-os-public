import { useState } from 'react';
import { GripVertical, ChevronUp, ChevronDown } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useGoalStore } from '../../store/goalStore';
import { orderByDependencies } from '../../utils/dependencies';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goals: RoadmapGoal[];
  onClose: () => void;
}

export function ReorderGoalsModal({ goals, onClose }: Props) {
  const reorderGoals = useGoalStore((s) => s.reorderGoals);
  const [order, setOrder] = useState(goals.map((g) => g.id));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const byId = new Map(goals.map((g) => [g.id, g]));

  // A goal can't be moved ahead of the goals it depends on: a move that would do that snaps back as far as it must.
  const enforce = (ids: string[]) =>
    orderByDependencies(ids.map((id) => ({ id, dependsOn: byId.get(id)?.dependsOn }))).map((x) => x.id);

  function move(id: string, delta: number) {
    setOrder((prev) => {
      const i = prev.indexOf(id);
      const j = i + delta;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return enforce(next);
    });
  }

  function handleDrop(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    setOrder((prev) => {
      const next = prev.filter((id) => id !== draggedId);
      const targetIndex = next.indexOf(targetId);
      next.splice(targetIndex, 0, draggedId);
      return enforce(next);
    });
    setDraggedId(null);
  }

  function handleSave() {
    reorderGoals(order);
    onClose();
  }

  return (
    <Modal title={t('roadmap.reorder.title')} onClose={onClose} size="md">
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {t('roadmap.reorder.intro')}
        </p>
        <div className="space-y-1.5">
          {order.map((id) => {
            const goal = byId.get(id);
            if (!goal) return null;
            return (
              <div
                key={id}
                draggable
                onDragStart={() => setDraggedId(id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(id)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-grab active:cursor-grabbing"
              >
                <GripVertical size={16} className="text-slate-300 dark:text-slate-600" />
                <span>{goal.icon ?? '🎯'}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-slate-700 dark:text-slate-200 truncate">{goal.title}</span>
                  {goal.dependencies.some((d) => byId.has(d.id)) && (
                    <span className="block text-[11px] text-slate-500 dark:text-slate-450 truncate">
                      {t('roadmap.reorder.after', { list: goal.dependencies.filter((d) => byId.has(d.id)).map((d) => d.title).join(', ') })}
                    </span>
                  )}
                </span>
                <div className="flex flex-col">
                  <button onClick={() => move(id, -1)} className="text-slate-500 dark:text-slate-450 hover:text-violet-500">
                    <ChevronUp size={14} />
                  </button>
                  <button onClick={() => move(id, 1)} className="text-slate-500 dark:text-slate-450 hover:text-violet-500">
                    <ChevronDown size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button onClick={handleSave} className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">
            {t('roadmap.reorder.save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
