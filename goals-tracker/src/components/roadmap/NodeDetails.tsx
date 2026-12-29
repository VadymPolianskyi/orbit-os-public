import { useState } from 'react';
import { Check, ChevronRight, Circle, CircleDot, Clock, CornerDownRight, GitBranchPlus, Hash, Link2, Paperclip, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { TaskCheckbox } from './TaskCheckbox';
import { DueDateBadge } from './DueDateBadge';
import { LinkedHabitBadge } from './LinkedHabitBadge';
import { AttachmentList } from './AttachmentList';
import { PathMenu } from './PathMenu';
import { DependencySection } from './DependencySection';
import { MeasureEditor } from './MeasureEditor';
import { TimeSection } from './TimeSection';
import { useTimeLog } from './useTimeLog';
import { useGoalStore } from '../../store/goalStore';
import { useHabitStore } from '../../store/habitStore';
import { useHobbyStore } from '../../store/hobbyStore';
import { Link } from 'react-router-dom';
import { currentStreak } from '../../utils/habitStats';
import { formatMinutes } from '../../utils/timeStats';
import { formatMeasure } from '../../utils/progress';
import { nextSteps, usesMeasure, type RoadmapNode } from '../../utils/roadmapTree';
import { withUndo } from '../../utils/undo';
import type { Status } from '../../types';
import { t } from '../../i18n';

interface Props {
  node: RoadmapNode;
  listSubGoals: boolean; // false when its sub-goals are already on the map above
  onOpenChild: (id: string) => void;
  onGoTo: (id: string) => void; // jump to a node in the dependency list
  onEdit: () => void;
  onDelete: () => void;
  onAddSubGoal: () => void;
  onEditDependencies: () => void;
  onMakeSubGoal?: () => void;
  onPlaced?: (pathId: string) => void;
}

const MAX_SUBGOALS = 6;
const MAX_STEPS = 4;

const heading = 'text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-1';
const textButton =
  'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors';
const addChip =
  'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-violet-400 hover:text-violet-500 transition-colors';

function Dot({ status }: { status: Status }) {
  const classes =
    status === 'completed'
      ? 'bg-violet-500 border-violet-500'
      : status === 'in-progress'
        ? 'bg-white dark:bg-slate-900 border-violet-500'
        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600';
  return <span className={`w-3 h-3 rounded-full border-2 flex-shrink-0 ${classes}`} />;
}

/**
 * Everything about a goal or sub-goal, inside the panel. Only sections with something in them are shown;
 * whatever is still empty (dependencies, links, a counter, time) waits as a small "add" chip instead.
 */
export function NodeDetails({ node, listSubGoals, onOpenChild, onGoTo, onEdit, onDelete, onAddSubGoal, onEditDependencies, onMakeSubGoal, onPlaced }: Props) {
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  const addTask = useGoalStore((s) => s.addTask);
  const cycleTaskStatus = useGoalStore((s) => s.cycleTaskStatus);
  const deleteTask = useGoalStore((s) => s.deleteTask);
  const habits = useHabitStore((s) => s.habits);
  const logs = useHabitStore((s) => s.logs);
  const hobbies = useHobbyStore((s) => s.hobbies);
  const [newTask, setNewTask] = useState('');
  const [attaching, setAttaching] = useState(false);
  const { dialog: timeDialog, openLog } = useTimeLog();

  const linkedHabits =
    node.kind === 'goal'
      ? habits.filter((h) => h.linkedGoalId === node.id).map((h) => ({ id: h.id, name: h.name, emoji: h.emoji, streakDays: currentStreak(logs, h.id) }))
      : [];
  const linkedHobbies = node.kind === 'goal' ? hobbies.filter((h) => h.linkedGoalId === node.id) : [];
  const attachments = node.kind === 'goal' ? (node.attachments ?? []) : [];
  const bareLeaf = node.kind === 'subgoal' && node.tasks.length === 0 && node.subGoals.length === 0;
  const hasLinks = node.dependencies.length + node.dependents.length > 0;
  const closed = node.statusOverride === 'completed';
  const logTime = () => openLog({ kind: 'subgoal', targetId: node.id, title: node.title });

  // Its own tasks are listed in full below; "next steps" is for the ones deeper down.
  const showSteps = node.subGoals.length > 0;
  const { steps, total: openTasks } = nextSteps(node, MAX_STEPS);
  const subGoals = listSubGoals ? node.subGoals.slice(0, MAX_SUBGOALS) : [];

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

  return (
    <div className="space-y-4">
      {node.description && <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{node.description}</p>}
      {((node.tags?.length ?? 0) > 0 || linkedHabits.length > 0 || linkedHobbies.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {node.tags?.map((tag) => (
            <span key={tag} className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400">
              {tag}
            </span>
          ))}
          {linkedHabits.map((h) => (
            <LinkedHabitBadge key={h.id} emoji={h.emoji} name={h.name} streakDays={h.streakDays} />
          ))}
          {linkedHobbies.map((h) => (
            <Link
              key={h.id}
              to="/hobbies"
              state={{ hobbyId: h.id }}
              className="inline-flex items-center gap-1 text-xs bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-violet-600 hover:dark:text-violet-400 px-2 py-1 rounded-full"
            >
              {h.emoji} {h.name}
            </Link>
          ))}
        </div>
      )}

      {node.kind === 'subgoal' && (
        <section>
          <h3 className={heading}>{t('roadmap.detail.tasks')}</h3>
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
            <Plus size={14} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
            <input
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitTask()}
              placeholder={t('roadmap.detail.addTaskPh')}
              aria-label={t('roadmap.addTask')}
              className="flex-1 min-w-0 text-sm bg-transparent border-none outline-none text-slate-700 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-450 py-1"
            />
            {newTask.trim() && (
              <button onClick={submitTask} className="px-2.5 py-1 text-xs font-medium rounded-lg text-white bg-violet-500 hover:bg-violet-600 transition-colors">
                {t('roadmap.add')}
              </button>
            )}
          </div>
        </section>
      )}

      {(subGoals.length > 0 || (showSteps && steps.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
          {subGoals.length > 0 && (
            <section>
              <h3 className={heading}>{t('roadmap.subGoals')}</h3>
              <ul>
                {subGoals.map((sg) => (
                  <li key={sg.id}>
                    <button
                      onClick={() => onOpenChild(sg.id)}
                      title={t('roadmap.openNamed', { title: sg.title })}
                      className="group flex items-center gap-2 w-full px-1.5 py-1.5 -mx-1.5 rounded-lg text-left hover:bg-slate-50 hover:dark:bg-slate-800/60 transition-colors"
                    >
                      <Dot status={sg.status} />
                      <span className="flex-1 min-w-0 truncate text-sm text-slate-700 dark:text-slate-200">{sg.title}</span>
                      {usesMeasure(sg) ? (
                        <span className="text-[11px] text-slate-500 dark:text-slate-450">{formatMeasure(sg.measure)}</span>
                      ) : (
                        sg.taskCount > 0 && <span className="text-[11px] text-slate-500 dark:text-slate-450">{sg.progress}%</span>
                      )}
                      {sg.waitingOn.length > 0 && (
                        <span title={t('roadmap.waitingOnList', { list: sg.waitingOn.map((d) => d.title).join(', ') })} className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      )}
                      <ChevronRight size={13} className="text-slate-300 dark:text-slate-600 group-hover:text-violet-500" />
                    </button>
                  </li>
                ))}
                {node.subGoals.length > subGoals.length && (
                  <li className="text-xs text-slate-500 dark:text-slate-450 pt-1">{t('roadmap.more', { count: node.subGoals.length - subGoals.length })}</li>
                )}
              </ul>
            </section>
          )}
          {showSteps && steps.length > 0 && (
            <section>
              <h3 className={heading}>{t('roadmap.nextSteps')}</h3>
              <ul>
                {steps.map(({ task, trail }) => {
                  const Icon = task.status === 'in-progress' ? CircleDot : Circle;
                  return (
                    <li key={task.id} className="flex items-start gap-2 py-1">
                      <button
                        onClick={() => cycleTaskStatus(task.id)}
                        title={t('roadmap.advanceStatus')}
                        aria-label={`${t('roadmap.advanceStatus')}: ${task.title}`}
                        className={`p-1 -m-1 mt-[-2px] flex-shrink-0 ${task.status === 'in-progress' ? 'text-amber-500 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'} hover:text-violet-500`}
                      >
                        <Icon size={16} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-700 dark:text-slate-200">{task.title}</p>
                        {trail.length > 0 && <p className="text-[11px] text-slate-500 dark:text-slate-450 truncate">{trail.join(' › ')}</p>}
                      </div>
                      <DueDateBadge dueDate={task.dueDate} />
                    </li>
                  );
                })}
                {openTasks > steps.length && <li className="text-xs text-slate-500 dark:text-slate-450 pt-1">{t('roadmap.moreOpen', { count: openTasks - steps.length })}</li>}
              </ul>
            </section>
          )}
        </div>
      )}

      {bareLeaf && node.measure && (
        <section>
          <h3 className={heading}>{t('roadmap.detail.counter')}</h3>
          <MeasureEditor value={node.measure} onChange={(measure) => updateSubGoal(node.id, { measure })} />
        </section>
      )}
      {hasLinks && <DependencySection node={node} onGoTo={onGoTo} onEdit={onEditDependencies} />}
      {node.kind === 'goal' && (attachments.length > 0 || attaching) && <AttachmentList goalId={node.id} attachments={attachments} />}
      {node.kind === 'subgoal' && node.minutes > 0 && <TimeSection node={node} onLog={logTime} />}
      {node.kind === 'goal' && node.minutes > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-450">{t('roadmap.logged', { time: formatMinutes(node.minutes) })}</p>
      )}

      <div className="flex flex-wrap gap-1.5">
        <button onClick={onAddSubGoal} className={addChip}>
          <GitBranchPlus size={13} /> {t('roadmap.addSubGoal')}
        </button>
        {!hasLinks && (
          <button onClick={onEditDependencies} className={addChip}>
            <Link2 size={13} /> {t('roadmap.chip.dependsOn')}
          </button>
        )}
        {node.kind === 'goal' && attachments.length === 0 && !attaching && (
          <button onClick={() => setAttaching(true)} className={addChip}>
            <Paperclip size={13} /> {t('roadmap.chip.attach')}
          </button>
        )}
        {bareLeaf && !node.measure && (
          <button onClick={() => updateSubGoal(node.id, { measure: { done: 0, total: 10, unit: 'steps' } })} title={t('roadmap.measure.add')} className={addChip}>
            <Hash size={13} /> {t('roadmap.detail.counter')}
          </button>
        )}
        {node.kind === 'subgoal' && node.minutes === 0 && (
          <button onClick={logTime} className={addChip}>
            <Clock size={13} /> {t('roadmap.logTime')}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
        {(node.status !== 'completed' || closed) && (
          <button onClick={() => setOverride(closed ? undefined : 'completed')} className={textButton}>
            {closed ? <RotateCcw size={13} /> : <Check size={13} />}
            {closed ? t('roadmap.reopen') : t('roadmap.markComplete')}
          </button>
        )}
        <button onClick={onEdit} className={textButton}>
          <Pencil size={13} /> {t('common.edit')}
        </button>
        {node.kind === 'goal' && <PathMenu goal={node} variant="button" onPlaced={onPlaced} />}
        {onMakeSubGoal && (
          <button onClick={onMakeSubGoal} title={t('roadmap.detail.makeSubTitle')} className={textButton}>
            <CornerDownRight size={13} /> {t('roadmap.detail.makeSub')}
          </button>
        )}
        <button onClick={onDelete} className={`${textButton} sm:ml-auto hover:!text-rose-500 hover:!border-rose-300 dark:hover:!border-rose-500/40`}>
          <Trash2 size={13} /> {t('common.delete')}
        </button>
      </div>
      {timeDialog}
    </div>
  );
}
