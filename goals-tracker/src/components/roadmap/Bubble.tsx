import { Check, Flag, Link2, Plus } from 'lucide-react';
import { GoalProgressRing } from './GoalProgressRing';
import { dueDateUrgency } from '../../utils/dueDateStatus';
import { counterText } from '../../utils/roadmapTree';
import { importanceLabel } from '../../utils/importance';
import { formatMinutes } from '../../utils/timeStats';
import type { Point } from '../../utils/flowLayout';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface BubbleProps {
  node: RoadmapNode;
  at: Point;
  size: number;
  /** Where the bubble "splits off from". Omit for the focused bubble, which just pops in. */
  from?: Point;
  index?: number;
  focused?: boolean;
  selected?: boolean;
  caption?: string; // small line above the title, e.g. "Final step"
  /** Present when the bubble can be dragged: the pointer handlers to put on it. */
  dragHandlers?: Pick<React.HTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;
  dragging?: boolean;
  /** Pushed to the background while another step's connections are highlighted. */
  dimmed?: boolean;
  /** The step to work on next: pulses gently. */
  next?: boolean;
  onClick: () => void;
  title?: string;
}

const ACCENT = '#8b5cf6';
// Behind the words of a label, so a line passing under them never makes them hard to read.
const HALO = 'box-decoration-clone px-1 rounded bg-slate-50/85 dark:bg-slate-950/85';

// The bubble's circle: filled when completed, ringed with progress while in
// progress, muted when not started — the same language as the path's GoalNode.
function Circle({ node, size, focused }: { node: RoadmapNode; size: number; focused: boolean }) {
  const color = node.color ?? ACCENT;
  const icon = node.icon ?? (node.kind === 'goal' ? '🎯' : '📌');
  const emojiSize = focused ? 'text-4xl' : 'text-xl';

  if (node.status === 'completed') {
    return (
      <div
        className="relative rounded-full border-2 border-white dark:border-slate-950 flex items-center justify-center"
        style={{ width: size, height: size, backgroundColor: color }}
      >
        <Check size={focused ? 36 : 24} className="text-white" strokeWidth={3} />
      </div>
    );
  }
  if (node.status === 'in-progress') {
    return (
      <div
        className="relative rounded-full bg-white dark:bg-slate-900 flex items-center justify-center"
        style={{ width: size, height: size, border: `${focused ? 4 : 2}px solid ${color}` }}
      >
        <GoalProgressRing progress={node.progress} size={size - (focused ? 14 : 10)} strokeWidth={focused ? 4 : 3} />
        <span className={`absolute ${emojiSize}`}>{icon}</span>
      </div>
    );
  }
  return (
    <div
      className="relative rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <span className={`${emojiSize} opacity-60`}>{icon}</span>
    </div>
  );
}

export function Bubble({ node, at, size, from, index = 0, focused = false, selected = false, caption, dragHandlers, dragging = false, dimmed = false, next = false, onClick, title }: BubbleProps) {
  const urgency = node.status !== 'completed' ? dueDateUrgency(node.targetDate) : 'none';
  const flagged = node.importance === 'high' || node.importance === 'urgent';
  const dim = node.status === 'not-started' && !focused;
  // What's been counted / spent so far — shown right under the title.
  const subline = [counterText(node), node.minutes > 0 ? formatMinutes(node.minutes) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      data-map-node={node.id}
      {...dragHandlers}
      className={`absolute flex flex-col items-center rounded-full group ${from ? 'bubble-split' : 'bubble-pop'} ${
        dragHandlers ? (dragging ? 'cursor-grabbing select-none z-30' : 'cursor-grab') : ''
      }`}
      style={
        {
          left: at.x,
          top: at.y,
          transform: 'translate(-50%, -50%)',
          // Pressing a draggable bubble must not start a page scroll on touch screens.
          touchAction: dragHandlers ? 'none' : undefined,
          '--sx': `${(from?.x ?? at.x) - at.x}px`,
          '--sy': `${(from?.y ?? at.y) - at.y}px`,
          '--delay': `${from ? 60 + index * 45 : 0}ms`,
        } as React.CSSProperties
      }
    >
      <div
        className={`relative group-hover:scale-105 group-focus-visible:scale-105 group-active:scale-95 transition-all duration-300 ${dimmed ? 'opacity-30' : ''} ${
          selected ? 'ring-4 ring-violet-300/60 dark:ring-violet-400/40 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-950 rounded-full' : ''
        } ${dragging ? 'scale-110' : ''}`}
      >
        {focused && <div className="absolute -inset-3 rounded-full bg-violet-400/20 dark:bg-violet-400/10 blur-xl animate-roadmap-pulse" />}
        {next && <span aria-hidden className="next-step-ring absolute inset-0 rounded-full border-2 border-violet-400" />}
        {/* Re-keyed on its status, so finishing a step pops. */}
        <div key={node.status} className={node.status === 'completed' ? 'animate-pop' : ''}>
        <Circle node={node} size={size} focused={focused} />
        </div>
        {node.waitingOn.length > 0 && (
          <span
            title={t('roadmap.waitingOnList', { list: node.waitingOn.map((d) => d.title).join(', ') })}
            className="absolute -bottom-1 -left-1 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center border-2 border-white dark:border-slate-950"
          >
            <Link2 size={10} strokeWidth={3} />
          </span>
        )}
        {!focused && node.subGoals.length > 0 && (
          <span
            title={t('roadmap.subGoalCount', { count: node.subGoals.length })}
            className="absolute -bottom-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-violet-500 text-white text-[10px] font-semibold flex items-center justify-center border-2 border-white dark:border-slate-950"
          >
            {node.subGoals.length}
          </span>
        )}
        {flagged && (
          <span
            title={importanceLabel(node.importance!)}
            className={`absolute -top-1 -left-1 w-5 h-5 rounded-full flex items-center justify-center text-white border-2 border-white dark:border-slate-950 ${
              node.importance === 'urgent' ? 'bg-rose-500' : 'bg-amber-500'
            }`}
          >
            <Flag size={9} strokeWidth={3} />
          </span>
        )}
        {(urgency === 'overdue' || urgency === 'due-soon') && (
          <span
            title={urgency === 'overdue' ? t('roadmap.overdue') : t('roadmap.dueSoon')}
            className={`absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-950 ${
              urgency === 'overdue' ? 'bg-rose-500' : 'bg-amber-500'
            }`}
          />
        )}
      </div>
      <span
        data-map-label
        className={`absolute top-full w-36 text-center transition-opacity duration-300 ${dimmed ? 'opacity-30' : ''}`}
        style={{ left: '50%', transform: 'translateX(-50%)', marginTop: focused ? 14 : 8 }}
      >
        {caption && <span className="block text-[10px] font-semibold uppercase tracking-wide text-violet-500 dark:text-violet-400 mb-0.5"><span className={HALO}>{caption}</span></span>}
        <span
          className={`block text-sm font-medium break-words ${focused ? 'text-base font-semibold' : ''} ${
            dim ? 'text-slate-500 dark:text-slate-450' : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          <span className={HALO}>{node.title}</span>
        </span>
        {subline && <span className="block text-[11px] text-slate-500 dark:text-slate-450 mt-0.5"><span className={HALO}>{subline}</span></span>}
      </span>
    </button>
  );
}

interface AddBubbleProps {
  at: Point;
  size: number;
  from: Point;
  index: number;
  label: string;
  onClick: () => void;
}

/** Dashed "+" slot that sits after the last child. */
export function AddBubble({ at, size, from, index, label, onClick }: AddBubbleProps) {
  return (
    <button
      onClick={onClick}
      className="absolute flex flex-col items-center rounded-full bubble-split"
      style={
        {
          left: at.x,
          top: at.y,
          transform: 'translate(-50%, -50%)',
          '--sx': `${from.x - at.x}px`,
          '--sy': `${from.y - at.y}px`,
          '--delay': `${60 + index * 45}ms`,
        } as React.CSSProperties
      }
    >
      <div
        className="rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-450 flex items-center justify-center hover:border-violet-400 hover:text-violet-500 dark:hover:border-violet-500 dark:hover:text-violet-400 transition-colors"
        style={{ width: size, height: size }}
      >
        <Plus size={20} />
      </div>
      <span className="absolute top-full mt-2 w-28 text-center text-xs text-slate-500 dark:text-slate-450">{label}</span>
    </button>
  );
}
