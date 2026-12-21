import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { DependencyPicker } from './DependencyPicker';
import { useDependencyOptions } from './useDependencyOptions';
import { useGoalStore } from '../../store/goalStore';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  node: RoadmapNode;
  onClose: () => void;
}

/** Just the "depends on" list — the quick way to change it without opening the whole form. */
export function DependenciesModal({ node, onClose }: Props) {
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  const [ids, setIds] = useState<string[]>(node.dependsOn ?? []);
  const options = useDependencyOptions(node);

  function save() {
    const dependsOn = ids.length > 0 ? ids : undefined;
    if (node.kind === 'goal') updateGoal(node.id, { dependsOn });
    else updateSubGoal(node.id, { dependsOn });
    onClose();
  }

  return (
    <Modal title={t('roadmap.deps.title')} onClose={onClose} size="sm">
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
        {node.kind === 'goal' ? t('roadmap.deps.introGoal') : t('roadmap.deps.introSub')} <span className="font-medium text-slate-700 dark:text-slate-200">{node.title}</span>.
      </p>
      <DependencyPicker
        options={options}
        value={ids}
        onChange={setIds}
        emptyText={node.kind === 'goal' ? t('roadmap.form.noOtherGoals') : t('roadmap.form.noOtherSubs')}
      />
      <div className="flex gap-2 pt-4">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button type="button" onClick={save} className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">
          {t('common.save')}
        </button>
      </div>
    </Modal>
  );
}
