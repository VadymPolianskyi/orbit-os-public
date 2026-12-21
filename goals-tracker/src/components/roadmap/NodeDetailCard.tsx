import { useState } from 'react';
import { Pencil, Trash2, Plus, Check, RotateCcw, GitBranchPlus, CornerDownRight } from 'lucide-react';
import { TaskCheckbox } from './TaskCheckbox';
import { DueDateBadge } from './DueDateBadge';
import { ImportanceBadge } from './ImportanceBadge';
import { LinkedHabitBadge } from './LinkedHabitBadge';
import { AttachmentList } from './AttachmentList';
import { PathMenu } from './PathMenu';
import { DependencySection } from './DependencySection';
import { MeasureEditor } from './MeasureEditor';
import { TimeSection } from './TimeSection';
import { useTimeLog } from './useTimeLog';
import { StatusPill } from './StatusPill';
import { useGoalStore } from '../../store/goalStore';
import { useHabitStore } from '../../store/habitStore';
import { currentStreak } from '../../utils/habitStats';
import { formatMinutes } from '../../utils/timeStats';
import { counterText } from '../../utils/roadmapTree';
import { withUndo } from '../../utils/undo';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import type { Status } from '../../types';
import { t } from '../../i18n';

interface Props {
  node: RoadmapNode;
  onEdit: () => void;
  onDelete: () => void;
  onAddSubGoal: () => void;
  onGoTo: (id: string) => void; // jump to a node in the dependency list
  onEditDependencies: () => void;
  onMakeSubGoal?: () => void; // goals only — opens the "make it a sub-goal" dialog
}

const iconButton =
  'p-1.5 text-slate-500 dark:text-slate-450 rounded-lg transition-colors';
const textButton =
  'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors';

/** Everything about the focused node: its data, quick actions, and — for a sub-goal — its own tasks. */
export function NodeDetailCard({ node, onEdit, onDelete, onAddSubGoal, onGoTo, onEditDependencies, onMakeSubGoal }: Props) {
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  const addTask = useGoalStore((s) => s.addTask);
  const cycleTaskStatus = useGoalStore((s) => s.cycleTaskStatus);
  const deleteTask = useGoalStore((s) => s.deleteTask);
  const habits = useHabitStore((s) => s.habits);
  const logs = useHabitStore((s) => s.logs);
  const [newTask, setNewTask] = useState('');
  const { dialog: timeDialog, openLog } = useTimeLog();

  const linkedHabits =
    node.kind === 'goal'
      ? habits.filter((h) => h.linkedGoalId === node.id).map((h) => ({ id: h.id, name: h.name, emoji: h.emoji, streakDays: currentStreak(logs, h.id) }))
      : [];

  function setOverride(statusOverride: Status | undefined) {
    if (node.kind === 'goal') updateGoal(node.id, { statusOverride });
    else updateSubGoal(node.id, { statusOverride });
  }

  function submitTask() {
    const title = newTask.trim();
    if (!title || node.kind !== 'subgoal') return;
    addTask(node.id, { title });
    setNewTask('');
  }

  const closed = node.statusOverride === 'completed';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">
            {node.icon && <span className="mr-2">{node.icon}</span>}
            {node.title}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <StatusPill status={node.status} />
            <ImportanceBadge importance={node.importance} />
            {node.status !== 'completed' && <DueDateBadge dueDate={node.targetDate} />}
            {node.targetDate && <span className="text-[11px] text-slate-500 dark:text-slate-450">{t('roadmap.detail.target', { date: node.targetDate })}</span>}
            {node.tags?.map((t) => (
              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400">
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={onAddSubGoal} className={textButton}>
            <GitBranchPlus size={13} /> {t('roadmap.addSubGoal')}
          </button>
          {(node.status !== 'completed' || closed) && (
            <button onClick={() => setOverride(closed ? undefined : 'completed')} className={textButton}>
              {closed ? <RotateCcw size={13} /> : <Check size={13} />}
              {closed ? t('roadmap.reopen') : t('roadmap.markComplete')}
            </button>
          )}
          {node.kind === 'goal' && <PathMenu goal={node} variant="button" />}
          {node.kind === 'goal' && onMakeSubGoal && (
            <button onClick={onMakeSubGoal} title={t('roadmap.detail.makeSubTitle')} className={textButton}>
              <CornerDownRight size={13} /> {t('roadmap.detail.makeSub')}
            </button>
          )}
          <button onClick={onEdit} title={t('common.edit')} className={`${iconButton} hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10`}>
            <Pencil size={15} />
          </button>
          <button onClick={onDelete} title={t('common.delete')} className={`${iconButton} hover:text-rose-500 hover:bg-rose-50 hover:dark:bg-rose-400/10`}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {node.description && <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 whitespace-pre-line">{node.description}</p>}

      {/* The one place progress is shown. It follows the tasks (and sub-goals) on its own — nothing to keep up by hand. */}
      <section aria-label={t('roadmap.detail.progress')} className="mt-4">
        <div className="flex items-center gap-2">
          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${node.status === 'completed' ? 'bg-green-500' : 'bg-violet-500'}`}
              style={{ width: `${node.progress}%` }}
            />
          </div>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex-shrink-0">{node.progress}%</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-450 mt-1.5">
          {[
            counterText(node),
            node.subGoals.length > 0 ? t('roadmap.subGoalCount', { count: node.subGoals.length }) : null,
            node.minutes > 0 ? t('roadmap.logged', { time: formatMinutes(node.minutes) }) : null,
          ]
            .filter(Boolean)
            .join(' · ') || t('roadmap.detail.nothing')}
        </p>
      </section>

      {/* A hand-kept counter is only for something with nothing beneath it (pages read…); with tasks, progress is automatic. */}
      {node.kind === 'subgoal' && node.tasks.length === 0 && node.subGoals.length === 0 && (
        <section className="mt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-1">{t('roadmap.detail.counter')}</h3>
          <MeasureEditor value={node.measure} onChange={(measure) => updateSubGoal(node.id, { measure })} />
        </section>
      )}

      <DependencySection node={node} onGoTo={onGoTo} onEdit={onEditDependencies} />

      {linkedHabits.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {linkedHabits.map((h) => (
            <LinkedHabitBadge key={h.id} emoji={h.emoji} name={h.name} streakDays={h.streakDays} />
          ))}
        </div>
      )}

      {node.kind === 'goal' && (
        <div className="mt-3">
          <AttachmentList goalId={node.id} attachments={node.attachments ?? []} />
        </div>
      )}

      {node.kind === 'subgoal' && (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-1">{t('roadmap.detail.tasks')}</h3>
          {node.tasks.map((task) => (
            <TaskCheckbox
              key={task.id}
              task={task}
              onToggle={() => cycleTaskStatus(task.id)}
              onDelete={() => withUndo(t('roadmap.deletedTask', { title: task.title }), () => deleteTask(task.id))}
              onLogTime={() => openLog({ kind: 'task', targetId: task.id, title: task.title })}
            />
          ))}
          <div className="flex items-center gap-1.5 pt-1">
            <Plus size={14} className="text-slate-300 dark:text-slate-600 flex-shrink-0" />
            <input
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitTask()}
              placeholder={t('roadmap.detail.addTaskPh')}
              className="flex-1 text-sm bg-transparent border-none outline-none text-slate-700 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-450 py-1"
            />
          </div>
        </div>
      )}

      {node.kind === 'subgoal' && <TimeSection node={node} onLog={() => openLog({ kind: 'subgoal', targetId: node.id, title: node.title })} />}
      {timeDialog}

    </div>
  );
}
