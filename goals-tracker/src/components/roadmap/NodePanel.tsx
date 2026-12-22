import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Circle, CircleDot, Spline, X } from 'lucide-react';
import { NodeDetails } from './NodeDetails';
import { DueDateBadge } from './DueDateBadge';
import { ImportanceBadge } from './ImportanceBadge';
import { StatusPill } from './StatusPill';
import { useGoalStore } from '../../store/goalStore';
import { useNavStore } from '../../store/navStore';
import { counterText, nextSteps, type RoadmapNode } from '../../utils/roadmapTree';
import { t } from '../../i18n';

export interface NodePanelProps {
  node: RoadmapNode;
  /** Open this node's own map. Absent for the node whose map is already on screen. */
  onOpen?: () => void;
  onOpenChild: (id: string) => void;
  /** Absent when the panel is a fixed part of the page (a step with nothing beneath it has no map to cover). */
  onClose?: () => void;
  /** Start linking this step to the one that comes after it. */
  onConnect?: () => void;
  onGoTo: (id: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddSubGoal: () => void;
  onEditDependencies: () => void;
  onMakeSubGoal?: () => void; // goals only
  onPlaced?: (pathId: string) => void; // the goal was moved to a path from here
}

const SWIPE = 36; // px a finger travels on the bar before it counts as a swipe

const roundButton = 'p-2 rounded-lg text-slate-500 dark:text-slate-450 hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10 transition-colors';

/**
 * The selected goal or sub-goal, in a slim bar under the map: what it is, how far along, what's next.
 * It never opens over the map by itself: the bar expands to the full details only when asked (button or
 * swipe up), folds back (swipe down) and closes (✕, Esc, a tap on empty map, or another swipe down).
 */
export function NodePanel({ node, onOpen, onClose, onConnect, ...details }: NodePanelProps) {
  const cycleTaskStatus = useGoalStore((s) => s.cycleTaskStatus);
  const expandedPreference = useNavStore((s) => s.panelExpanded);
  const setExpanded = useNavStore((s) => s.setPanelExpanded);
  const fixed = onClose === undefined;
  const expanded = fixed || expandedPreference;
  const next = nextSteps(node, 1).steps[0];
  // Once it's gone, the next one starts slim again: it must never come up covering the map.
  useEffect(() => () => setExpanded(false), [setExpanded]);
  const swipeFrom = useRef<number | null>(null);

  function endSwipe(y: number) {
    const dy = swipeFrom.current === null ? 0 : y - swipeFrom.current;
    swipeFrom.current = null;
    if (fixed || Math.abs(dy) < SWIPE) return;
    if (dy < 0) setExpanded(true);
    else if (expanded) setExpanded(false);
    else onClose();
  }

  const ToggleIcon = expanded ? ChevronDown : ChevronUp;
  const NextIcon = next?.task.status === 'in-progress' ? CircleDot : Circle;

  return (
    <section
      aria-label={node.title}
      data-map-panel
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl ${fixed ? '' : 'shadow-xl shadow-slate-900/10 dark:shadow-black/40'}`}
    >
      <div
        className="px-4 pt-2 pb-3"
        style={{ touchAction: fixed ? undefined : 'none' }}
        onPointerDown={(e) => (swipeFrom.current = e.clientY)}
        onPointerUp={(e) => endSwipe(e.clientY)}
        onPointerCancel={() => (swipeFrom.current = null)}
      >
        {!fixed && <div aria-hidden className="mx-auto mb-1.5 h-1 w-9 rounded-full bg-slate-200 dark:bg-slate-700" />}
        <div className="flex items-center gap-2">
          <span className="text-xl flex-shrink-0" aria-hidden>{node.icon ?? (node.kind === 'goal' ? '🎯' : '📌')}</span>
          <div className="min-w-0 flex-1">
            <h2 className={`text-base font-semibold break-words text-slate-800 dark:text-slate-100 ${expanded ? '' : 'line-clamp-2 sm:line-clamp-1'}`}>{node.title}</h2>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-0.5">
              <StatusPill status={node.status} />
              <ImportanceBadge importance={node.importance} />
              {node.status !== 'completed' && <DueDateBadge dueDate={node.targetDate} />}
              {counterText(node) && <span className="text-xs text-slate-500 dark:text-slate-450">{counterText(node)}</span>}
            </div>
          </div>
          <div className="flex items-center flex-shrink-0">
            {onConnect && (
              <button onClick={onConnect} title={t('roadmap.connect.start')} aria-label={t('roadmap.connect.start')} className={roundButton}>
                <Spline size={17} />
              </button>
            )}
            {onOpen && (
              <button
                onClick={onOpen}
                className="flex items-center gap-1 mx-1 pl-3 pr-2 py-1.5 text-sm font-medium text-white bg-violet-500 hover:bg-violet-600 active:scale-95 rounded-lg transition-all"
              >
                {t('roadmap.open')} <ChevronRight size={15} />
              </button>
            )}
            {!fixed && (
              <>
                <button
                  onClick={() => setExpanded(!expanded)}
                  aria-expanded={expanded}
                  title={expanded ? t('roadmap.panel.less') : t('roadmap.panel.more')}
                  aria-label={expanded ? t('roadmap.panel.less') : t('roadmap.panel.more')}
                  className={roundButton}
                >
                  <ToggleIcon size={18} />
                </button>
                <button onClick={onClose} title={t('common.close')} aria-label={t('common.close')} className={roundButton}>
                  <X size={18} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 mt-2">
          <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${node.status === 'completed' ? 'bg-green-500' : 'bg-violet-500'}`}
              style={{ width: `${node.progress}%` }}
            />
          </div>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{node.progress}%</span>
        </div>
        {!expanded && next && (
          <div className="flex items-center gap-2 mt-1.5 text-sm text-slate-700 dark:text-slate-200">
            <button
              onClick={() => cycleTaskStatus(next.task.id)}
              title={t('roadmap.advanceStatus')}
              aria-label={`${t('roadmap.advanceStatus')}: ${next.task.title}`}
              className={`p-1 -m-1 flex-shrink-0 hover:text-violet-500 ${next.task.status === 'in-progress' ? 'text-amber-500 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}`}
            >
              <NextIcon size={16} />
            </button>
            <span className="text-slate-500 dark:text-slate-450 flex-shrink-0">{t('roadmap.panel.next')}</span>
            <span className="truncate">{next.task.title}</span>
          </div>
        )}
      </div>
      <div className="collapsible" data-open={expanded}>
        <div inert={!expanded}>
          <div className={`px-4 pb-4 ${fixed ? '' : 'max-h-[42vh] overflow-y-auto overscroll-contain'}`}>
            {/* Keyed so half-typed text never carries over to another node. */}
            <NodeDetails key={node.id} node={node} listSubGoals={onOpen !== undefined} {...details} />
          </div>
        </div>
      </div>
    </section>
  );
}
