import { useState } from 'react';
import { NodeFormModal, type NodeFormTarget } from './NodeFormModal';
import { DependenciesModal } from './DependenciesModal';
import { MoveGoalModal } from './MoveGoalModal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useGoalStore } from '../../store/goalStore';
import { withUndo } from '../../utils/undo';
import type { RoadmapGoal, RoadmapNode } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';


/**
 * The add/edit popup and the delete confirmation, shared by every view that
 * lets the user change a goal or sub-goal. Render `dialogs` somewhere in the
 * view and call the openers from buttons.
 */
export function useNodeDialogs(onDeleted?: (node: RoadmapNode) => void) {
  const deleteGoal = useGoalStore((s) => s.deleteGoal);
  const deleteSubGoal = useGoalStore((s) => s.deleteSubGoal);
  const [form, setForm] = useState<NodeFormTarget | null>(null);
  const [deleting, setDeleting] = useState<RoadmapNode | null>(null);
  const [editingDeps, setEditingDeps] = useState<RoadmapNode | null>(null);
  const [moving, setMoving] = useState<RoadmapGoal | null>(null);

  function confirmDelete() {
    if (!deleting) return;
    deleteGoal(deleting.id);
    onDeleted?.(deleting);
    setDeleting(null);
  }

  // A goal can carry attached files, which can't be un-deleted — so it still asks first. Sub-goals
  // (and everything inside them) go straight away, with an Undo toast.
  function requestDelete(node: RoadmapNode) {
    if (node.kind === 'goal') return setDeleting(node);
    withUndo(contents(node) ? t('roadmap.del.deletedWith', { title: node.title, what: contents(node) }) : t('roadmap.del.deleted', { title: node.title }), () => deleteSubGoal(node.id));
    onDeleted?.(node);
  }

  function contents(node: RoadmapNode) {
    return [
      node.descendantCount > 0 ? t('roadmap.del.nested', { count: node.descendantCount }) : null,
      node.taskCount > 0 ? t('roadmap.move.tasks', { count: node.taskCount }) : null,
    ]
      .filter(Boolean)
      .join(', ');
  }

  function deleteMessage(node: RoadmapNode) {
    const inside = [
      node.descendantCount > 0 ? t('roadmap.move.subs', { count: node.descendantCount }) : null,
      node.taskCount > 0 ? t('roadmap.move.tasks', { count: node.taskCount }) : null,
    ].filter(Boolean);
    return (
      <>
        {node.kind === 'goal' ? t('roadmap.del.askGoal') : t('roadmap.del.askSub')} <span className="font-semibold">"{node.title}"</span>
        {inside.length > 0 ? t('roadmap.del.inside', { what: inside.join(', ') }) : ''}?
      </>
    );
  }

  const dialogs = (
    <>
      {moving && <MoveGoalModal goal={moving} onClose={() => setMoving(null)} />}
      {editingDeps && <DependenciesModal node={editingDeps} onClose={() => setEditingDeps(null)} />}
      {form && <NodeFormModal target={form} onClose={() => setForm(null)} />}
      {deleting && <ConfirmDialog message={deleteMessage(deleting)} onCancel={() => setDeleting(null)} onConfirm={confirmDelete} />}
    </>
  );

  return {
    dialogs,
    openAddGoal: (pathId?: string) => setForm({ mode: 'add-goal', pathId }),
    openAddSubGoal: (parent: RoadmapNode) => setForm({ mode: 'add-subgoal', parent }),
    openEdit: (node: RoadmapNode) => setForm({ mode: 'edit', node }),
    requestDelete,
    openDependencies: (node: RoadmapNode) => setEditingDeps(node),
    openMoveGoal: (goal: RoadmapGoal) => setMoving(goal),
  };
}
