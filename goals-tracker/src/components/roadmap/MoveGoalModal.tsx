import { useMemo, useState } from 'react';
import { CornerDownRight, Search } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useGoalStore } from '../../store/goalStore';
import { useHabitStore } from '../../store/habitStore';
import { useNavStore } from '../../store/navStore';
import { toast } from '../../store/toastStore';
import { useRoadmapData, type RoadmapGoal, type RoadmapSubGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goal: RoadmapGoal;
  onClose: () => void;
}

interface Target {
  goalId: string;
  subGoalId?: string;
  title: string;
}

const INDENT_PX = 18;

/** Make a goal a sub-goal: pick the goal — or the sub-goal inside one — it should go under. */
export function MoveGoalModal({ goal, onClose }: Props) {
  const goals = useRoadmapData();
  const paths = useGoalStore((s) => s.paths);
  const convert = useGoalStore((s) => s.convertGoalToSubGoal);
  const habits = useHabitStore((s) => s.habits);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const q = query.trim().toLowerCase();

  const others = useMemo(() => goals.filter((g) => g.id !== goal.id), [goals, goal.id]);
  const matches = (n: RoadmapGoal | RoadmapSubGoal): boolean => n.title.toLowerCase().includes(q) || n.subGoals.some(matches);

  // What the move will cost, so nothing is lost by surprise.
  const subCount = goal.descendantCount;
  const pathName = paths.find((p) => p.id === goal.pathId)?.name;
  const fileCount = goal.attachments?.length ?? 0;
  const habitCount = habits.filter((h) => h.linkedGoalId === goal.id).length;
  const consequences = [
    subCount > 0 || goal.taskCount > 0
      ? t('roadmap.move.comesWith', { what: [subCount > 0 ? t('roadmap.move.subs', { count: subCount }) : null, goal.taskCount > 0 ? t('roadmap.move.tasks', { count: goal.taskCount }) : null].filter(Boolean).join(t('roadmap.move.and')) })
      : null,
    pathName ? t('roadmap.move.leavesPath', { path: pathName }) : null,
    goal.dependencies.length > 0 ? t('roadmap.move.depsDropped') : null,
    goal.dependents.length > 0 ? t('roadmap.move.dependents', { count: goal.dependents.length }) : null,
    fileCount > 0 ? t('roadmap.move.files', { count: fileCount }) : null,
    habitCount > 0 ? t('roadmap.move.habits', { count: habitCount }) : null,
  ].filter((c): c is string => c !== null);

  function submit() {
    if (!target) return;
    if (!convert(goal.id, { goalId: target.goalId, subGoalId: target.subGoalId })) return;
    // The goal's quick-look dock (if open) is about something that no longer exists as a goal.
    if (useNavStore.getState().selectedId === goal.id) useNavStore.getState().setSelectedId(null);
    toast(t('roadmap.move.done', { goal: goal.title, target: target.title }), { tone: 'success' });
    onClose();
  }

  function row(node: RoadmapGoal | RoadmapSubGoal, depth: number, root: RoadmapGoal, ancestorMatched: boolean): React.ReactNode {
    const selfMatched = q !== '' && node.title.toLowerCase().includes(q);
    if (q && !ancestorMatched && !matches(node)) return null;
    const t: Target = node.kind === 'goal' ? { goalId: node.id, title: node.title } : { goalId: root.id, subGoalId: node.id, title: node.title };
    const selected = target?.goalId === t.goalId && target?.subGoalId === t.subGoalId;
    return (
      <li key={node.id}>
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => setTarget(t)}
          className={`flex items-center gap-2 w-full py-2 pr-3 rounded-lg text-left text-sm transition-colors ${
            selected ? 'bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-300' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:dark:bg-slate-800/60'
          }`}
          style={{ paddingLeft: 10 + depth * INDENT_PX }}
        >
          <span className={`w-3.5 h-3.5 rounded-full border-2 flex-shrink-0 ${selected ? 'border-violet-500 bg-violet-500 ring-2 ring-violet-200 dark:ring-violet-500/30' : 'border-slate-300 dark:border-slate-600'}`} />
          <span className="flex-shrink-0">{node.icon ?? (node.kind === 'goal' ? '🎯' : '📌')}</span>
          <span className={`truncate ${node.kind === 'goal' ? 'font-medium' : ''}`}>{node.title}</span>
        </button>
        {node.subGoals.length > 0 && <ul>{node.subGoals.map((c) => row(c, depth + 1, root, ancestorMatched || selfMatched))}</ul>}
      </li>
    );
  }

  return (
    <Modal
      title={t('roadmap.move.title')}
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!target}
            className="flex-1 flex items-center justify-center gap-1.5 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            <CornerDownRight size={15} /> {target ? t('roadmap.move.moveUnder') : t('roadmap.move.pickParent')}
          </button>
        </div>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
        {t('roadmap.move.introBefore')} <span className="font-medium text-slate-800 dark:text-slate-100">{goal.icon ?? '🎯'} {goal.title}</span> {t('roadmap.move.introAfter')}
      </p>
      {others.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-450">{t('roadmap.move.noOther')}</p>
      ) : (
        <>
          {others.length > 5 && (
            <div className="relative mb-2">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-450" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                placeholder={t('roadmap.move.searchPh')}
                aria-label={t('roadmap.move.searchLabel')}
                className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg pl-8 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          )}
          <ul role="radiogroup" aria-label={t('roadmap.move.newParent')} className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 p-1">
            {others.map((g) => row(g, 0, g, false))}
            {q && !others.some(matches) && <li className="px-3 py-4 text-center text-sm text-slate-500 dark:text-slate-450">{t('roadmap.noMatch', { query })}</li>}
          </ul>
          {consequences.length > 0 && (
            <ul className="mt-4 space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
              {consequences.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}
