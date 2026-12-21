import { Circle, CircleDot, ChevronRight, CornerDownRight, Pencil, X } from 'lucide-react';
import { DueDateBadge } from './DueDateBadge';
import { ImportanceBadge } from './ImportanceBadge';
import { PathMenu } from './PathMenu';
import { DependencySection } from './DependencySection';
import { formatMeasure } from '../../utils/progress';
import { usesMeasure } from '../../utils/roadmapTree';
import { formatMinutes } from '../../utils/timeStats';
import { StatusPill } from './StatusPill';
import { useGoalStore } from '../../store/goalStore';
import { nextSteps, type RoadmapNode } from '../../utils/roadmapTree';
import type { Status } from '../../types';
import { t } from '../../i18n';

interface Props {
  node: RoadmapNode;
  onOpen: () => void; // the "second click": open this node's section
  onOpenChild: (id: string) => void; // jump straight to one of its sub-goals
  onEdit: () => void;
  onClose?: () => void;
  onPlaced?: (pathId: string) => void; // the goal was moved to a path from here
  onGoTo: (id: string) => void; // jump to a node in the dependency list
  onEditDependencies: () => void;
  onMakeSubGoal?: () => void; // goals only
}

const MAX_SUBGOALS = 6;
const MAX_STEPS = 4;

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
 * The quick look at a goal/sub-goal that appears on the first click: where it
 * stands, what its sub-goals are and which steps (tasks) are next. Opening it —
 * the second click, or the Open button — splits it into bubbles.
 */
export function NodePreviewCard({ node, onOpen, onOpenChild, onEdit, onClose, onPlaced, onGoTo, onEditDependencies, onMakeSubGoal }: Props) {
  const cycleTaskStatus = useGoalStore((s) => s.cycleTaskStatus);
  const { steps, total: openTasks } = nextSteps(node, MAX_STEPS);
  const subGoals = node.subGoals.slice(0, MAX_SUBGOALS);
  const hiddenSubGoals = node.subGoals.length - subGoals.length;
  const empty = node.subGoals.length === 0 && openTasks === 0;
  const doneTasks = node.taskCount - openTasks;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 max-h-[45vh] overflow-y-auto">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        {/* Full row on phones so the title isn't squeezed out by the buttons; beside them from sm up. */}
        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 truncate">
            {node.icon && <span className="mr-2">{node.icon}</span>}
            {node.title}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <StatusPill status={node.status} />
            <ImportanceBadge importance={node.importance} />
            {node.status !== 'completed' && <DueDateBadge dueDate={node.targetDate} />}
            {node.tags?.map((t) => (
              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400">
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {node.kind === 'goal' && <PathMenu goal={node} variant="button" onPlaced={onPlaced} />}
          {node.kind === 'goal' && onMakeSubGoal && (
            <button
              onClick={onMakeSubGoal}
              title={t('roadmap.makeSubGoal')}
              aria-label={t('roadmap.makeSubGoal')}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-450 hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10 transition-colors"
            >
              <CornerDownRight size={15} />
            </button>
          )}
          <button
            onClick={onEdit}
            title={t('common.edit')}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-450 hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10 transition-colors"
          >
            <Pencil size={15} />
          </button>
          <button
            onClick={onOpen}
            className="flex items-center gap-1 pl-3 pr-2 py-1.5 text-sm font-medium text-white bg-violet-500 hover:bg-violet-600 rounded-lg transition-colors"
          >
            {t('roadmap.open')} <ChevronRight size={15} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              title={t('common.close')}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-450 hover:text-slate-600 hover:dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {node.description && <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 line-clamp-2">{node.description}</p>}

      <div className="flex items-center gap-2 mt-3">
        <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${node.status === 'completed' ? 'bg-green-500' : 'bg-violet-500'}`}
            style={{ width: `${node.progress}%` }}
          />
        </div>
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex-shrink-0">{node.progress}%</span>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">
        {usesMeasure(node) && <>{formatMeasure(node.measure)} · </>}
        {t('roadmap.subGoalCount', { count: node.subGoals.length })} · {t('roadmap.tasksDone', { done: doneTasks, count: node.taskCount })}
        {node.minutes > 0 && <> · {t('roadmap.logged', { time: formatMinutes(node.minutes) })}</>}
      </p>

      <DependencySection node={node} onGoTo={onGoTo} onEdit={onEditDependencies} />

      {empty ? (
        <p className="text-sm text-slate-500 dark:text-slate-450 mt-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-3 py-3">
          {t('roadmap.noSteps')}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 mt-4">
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-1">{t('roadmap.subGoals')}</h3>
            {subGoals.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-450">{t('roadmap.noSubGoals')}</p>
            ) : (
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
                      {sg.waitingOn.length > 0 && <span title={t('roadmap.waitingOnList', { list: sg.waitingOn.map((d) => d.title).join(', ') })} className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                      <ChevronRight size={13} className="text-slate-300 dark:text-slate-600 group-hover:text-violet-500" />
                    </button>
                  </li>
                ))}
                {hiddenSubGoals > 0 && <li className="text-xs text-slate-500 dark:text-slate-450 pt-1">{t('roadmap.more', { count: hiddenSubGoals })}</li>}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-1">{t('roadmap.nextSteps')}</h3>
            {steps.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-450">{node.taskCount > 0 ? t('roadmap.allTasksDone') : t('roadmap.noTasks')}</p>
            ) : (
              <ul>
                {steps.map(({ task, trail }) => {
                  const Icon = task.status === 'in-progress' ? CircleDot : Circle;
                  return (
                    <li key={task.id} className="flex items-start gap-2 py-1">
                      <button
                        onClick={() => cycleTaskStatus(task.id)}
                        title={t('roadmap.advanceStatus')}
                        className={`mt-0.5 flex-shrink-0 ${task.status === 'in-progress' ? 'text-amber-500 dark:text-amber-400' : 'text-slate-300 dark:text-slate-600'} hover:text-violet-500`}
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
            )}
          </section>
        </div>
      )}
    </div>
  );
}
