import { Check, Link2 } from 'lucide-react';
import { GoalProgressRing } from './GoalProgressRing';
import { dueDateUrgency } from '../../utils/dueDateStatus';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goal: RoadmapGoal;
  x: number;
  y: number;
  isFrontier: boolean;
  selected: boolean;
  index: number;
  onClick: () => void;
  /** Present when the node can be dragged: the pointer handlers to put on it. */
  dragHandlers?: Pick<React.HTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;
  dragging?: boolean;
}

export function GoalNode({ goal, x, y, isFrontier, selected, index, onClick, dragHandlers, dragging = false }: Props) {
  const size = isFrontier ? 64 : 56;
  const label = (
    <span
      data-map-label
      className={`absolute top-full mt-2 w-36 text-center text-sm font-medium line-clamp-3 break-words ${
        goal.status === 'not-started' && !isFrontier
          ? 'text-slate-500 dark:text-slate-450'
          : 'text-slate-700 dark:text-slate-200'
      }`}
      style={{ left: '50%', transform: 'translateX(-50%)' }}
    >
      {goal.title}
    </span>
  );

  // Informational-only overlay — never affects which visual branch below gets
  // picked, purely an extra dot drawn on top of whatever status already renders.
  const urgency = goal.status !== 'completed' ? dueDateUrgency(goal.targetDate) : 'none';
  const urgencyDot =
    urgency === 'overdue' || urgency === 'due-soon' ? (
      <span
        title={urgency === 'overdue' ? t('roadmap.overdue') : t('roadmap.dueSoon')}
        className={`absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-950 ${
          urgency === 'overdue' ? 'bg-rose-500' : 'bg-amber-500'
        }`}
      />
    ) : null;

  let node: React.ReactNode;

  if (goal.status === 'completed') {
    node = (
      <div
        className="relative rounded-full bg-violet-500 border-2 border-white dark:border-slate-950 flex items-center justify-center transition-colors"
        style={{ width: size, height: size, backgroundColor: goal.color }}
      >
        <Check size={22} className="text-white" strokeWidth={3} />
      </div>
    );
  } else if (isFrontier) {
    node = (
      <div className="relative" style={{ width: size, height: size }}>
        <div className="absolute -inset-2 rounded-full bg-violet-400/20 dark:bg-violet-400/10 blur-xl animate-roadmap-pulse" />
        <div
          className="relative rounded-full bg-white dark:bg-slate-900 border-4 border-violet-500 ring-2 ring-violet-400/40 flex items-center justify-center transition-colors"
          style={{ width: size, height: size, borderColor: goal.color }}
        >
          <GoalProgressRing progress={goal.progress} size={size - 12} strokeWidth={3.5} />
          <span className="absolute text-xl">{goal.icon ?? '🚩'}</span>
        </div>
      </div>
    );
  } else if (goal.status === 'in-progress') {
    node = (
      <div
        className="relative rounded-full bg-white dark:bg-slate-900 border-2 border-violet-500 flex items-center justify-center transition-colors"
        style={{ width: size, height: size, borderColor: goal.color }}
      >
        <GoalProgressRing progress={goal.progress} size={size - 10} strokeWidth={3} />
        <span className="absolute text-base">{goal.icon ?? '🎯'}</span>
      </div>
    );
  } else {
    node = (
      <div
        className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 flex items-center justify-center transition-colors"
        style={{ width: size, height: size }}
      >
        {/* No lock: nothing is locked, it just hasn't been started. */}
        <span className="text-base opacity-60">{goal.icon ?? '🎯'}</span>
      </div>
    );
  }

  return (
    <button
      onClick={onClick}
      title={selected ? t('roadmap.clickAgainDrag') : t('roadmap.clickPreviewDrag')}
      aria-pressed={selected}
      data-map-node={goal.id}
      {...dragHandlers}
      className={`absolute flex flex-col items-center rounded-full animate-[roadmap-node-in_0.5s_ease-out_both] ${
        dragHandlers ? (dragging ? 'cursor-grabbing select-none z-30' : 'cursor-grab') : ''
      }`}
      style={{
        left: x,
        top: y,
        transform: 'translate(-50%, -50%)',
        animationDelay: `${index * 60}ms`,
        // Pressing a draggable node must not start a page scroll on touch screens.
        touchAction: dragHandlers ? 'none' : undefined,
      }}
    >
      <div className={`relative transition-all duration-200 hover:scale-105 active:scale-95 ${dragging ? 'scale-110' : ''} ${selected ? 'ring-4 ring-violet-300/60 dark:ring-violet-400/40 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-950 rounded-full' : ''}`}>
        {node}
        {urgencyDot}
        {goal.waitingOn.length > 0 && (
          <span
            title={t('roadmap.waitingOnList', { list: goal.waitingOn.map((d) => d.title).join(', ') })}
            className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center border-2 border-white dark:border-slate-950"
          >
            <Link2 size={10} strokeWidth={3} />
          </span>
        )}
        {goal.subGoals.length > 0 && (
          <span
            title={t('roadmap.subsSplit', { count: goal.subGoals.length })}
            className="absolute -bottom-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-violet-500 text-white text-[10px] font-semibold flex items-center justify-center border-2 border-white dark:border-slate-950"
          >
            {goal.subGoals.length}
          </span>
        )}
      </div>
      {label}
    </button>
  );
}
