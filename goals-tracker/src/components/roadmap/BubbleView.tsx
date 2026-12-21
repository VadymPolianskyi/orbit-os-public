import { useState } from 'react';
import { ArrowLeft, ChevronRight, Plus, Undo2 } from 'lucide-react';
import { Bubble, AddBubble } from './Bubble';
import { NodeDetailCard } from './NodeDetailCard';
import { NodePreviewCard } from './NodePreviewCard';
import { useNodeDialogs } from './useNodeDialogs';
import { useContainerSize } from '../../hooks/useContainerWidth';
import { useTheme } from '../../hooks/useTheme';
import { useNodeDrag } from '../../hooks/useNodeDrag';
import { useGoalStore } from '../../store/goalStore';
import { applyFlowOffset, clampToStage, computeFlowLayout, estimateLabelLines, flowEdgePath, FINAL_ID, type Point } from '../../utils/flowLayout';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  /** Root-to-focused chain, goal first. The last entry is the final step the sub-goals lead to. */
  path: RoadmapNode[];
  onFocus: (id: string | null) => void; // null = back to the roadmap itself
  rootLabel?: string; // what the first breadcrumb calls the roadmap — the goal's path name when it's on one
}

const FALLBACK_WIDTH = 800; // before the container has been measured
const MIN_FIT_SCALE = 0.75; // a flow a little wider than its panel shrinks to fit, but not below this — smaller text isn't readable
const ACCENT = '#8b5cf6';

/**
 * The focused goal/sub-goal as the final step of a small flow: its sub-goals are laid out
 * by what they depend on and every one of them leads — through the others — into it.
 * Click a sub-goal once to preview it below, again to open it and see its own steps.
 */
export function BubbleView({ path, onFocus, rootLabel = 'Roadmap' }: Props) {
  const focus = path[path.length - 1];
  const parent = path.length > 1 ? path[path.length - 2] : null;
  const { theme } = useTheme();
  const muted = theme === 'dark' ? '#475569' : '#cbd5e1';
  const { ref, width } = useContainerSize<HTMLDivElement>();
  const { dialogs, openEdit, openAddSubGoal, requestDelete, openDependencies, openMoveGoal } = useNodeDialogs((deleted) => {
    if (deleted.id === focus.id) onFocus(parent?.id ?? null);
  });

  const children = focus.subGoals;
  const childById = new Map(children.map((c) => [c.id, c]));
  // Which bubble the card below is about. A stale id (we moved to another level) falls
  // back to the focused node; coming back out re-selects the bubble we just left.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = childById.get(selectedId ?? '') ?? focus;
  const clickChild = (id: string) => {
    if (drag.ignoreClick()) return;
    if (id === selected.id) onFocus(id);
    else setSelectedId(id);
  };
  // A dependency chip: a sibling is selected in place, anything else (another goal) is opened.
  const goTo = (id: string) => (childById.has(id) ? setSelectedId(id) : onFocus(id));
  const editDependencies = (n: RoadmapNode) => openDependencies(n);

  const layout = computeFlowLayout(
    children.map((c) => ({ id: c.id, dependsOn: c.dependencies.map((d) => d.id), labelLines: estimateLabelLines(c.title) })),
    width || FALLBACK_WIDTH,
    { finalLabelLines: Math.ceil(estimateLabelLines(focus.title) * 1.15) }
  );
  const childRadius = layout.bubbleSize / 2;
  // Slightly too wide for the panel? Shrink the whole stage to fit instead of hiding the final step off-screen.
  const scale = width > 0 && layout.width > width ? Math.max(MIN_FIT_SCALE, width / layout.width) : 1;

  // Where each bubble actually sits: the automatic spot, moved by whatever the user dragged it to.
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  const clearFlowOffsets = useGoalStore((s) => s.clearFlowOffsets);
  const orientationKey = layout.orientation === 'horizontal' ? 'h' : 'v';
  const posOf = (id: string): Point => {
    if (id === FINAL_ID) return layout.final;
    return applyFlowOffset(layout.positions.get(id)!, childById.get(id)?.flowOffset, layout.orientation);
  };
  const drag = useNodeDrag({
    scale,
    positionOf: posOf,
    clamp: (p) => clampToStage(p, layout),
    onDrop: (id, at) => {
      const auto = layout.positions.get(id)!;
      updateSubGoal(id, { flowOffset: { dx: Math.round(at.x - auto.x), dy: Math.round(at.y - auto.y), o: orientationKey } });
    },
  });
  const here = (id: string): Point => (drag.live?.id === id ? drag.live.at : posOf(id));
  const edges = (layout.ghostEdge ? [...layout.edges, layout.ghostEdge] : layout.edges).map((e) => ({
    ...e,
    from: e.fromId === layout.ghostEdge?.fromId ? e.from : here(e.fromId),
    to: here(e.toId),
  }));
  const hasOffsets = children.some((c) => c.flowOffset?.o === orientationKey);

  return (
    <div>
      <div className="flex items-center gap-2 mb-2 text-sm">
        <button
          onClick={() => onFocus(parent?.id ?? null)}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
        >
          <ArrowLeft size={14} /> {t('roadmap.back')}
        </button>
        <nav className="flex flex-wrap items-center gap-0.5 min-w-0 text-slate-500 dark:text-slate-450">
          <button onClick={() => onFocus(null)} className="hover:text-violet-500 transition-colors">
            {rootLabel}
          </button>
          {path.map((n, i) => (
            <span key={n.id} className="flex items-center gap-0.5 min-w-0">
              <ChevronRight size={13} className="flex-shrink-0" />
              {i === path.length - 1 ? (
                <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{n.title}</span>
              ) : (
                <button onClick={() => onFocus(n.id)} className="hover:text-violet-500 transition-colors truncate max-w-[10rem]">
                  {n.title}
                </button>
              )}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 flex-shrink-0">
          {hasOffsets && (
            <button
              onClick={() => clearFlowOffsets(children.map((c) => c.id))}
              title={t('roadmap.resetBubbles')}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
            >
              <Undo2 size={13} /> {t('roadmap.resetLayout')}
            </button>
          )}
          <button
            onClick={() => openAddSubGoal(focus)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-violet-600 dark:text-violet-300 border border-violet-200 dark:border-violet-500/40 hover:bg-violet-50 hover:dark:bg-violet-400/10 transition-colors whitespace-nowrap"
          >
            <Plus size={13} /> {t('roadmap.addSubGoal')}
          </button>
        </div>
      </div>

      {/* The stage is only wider than this box when there are too many steps to fit — then it scrolls sideways. */}
      <div ref={ref} className="w-full overflow-x-auto overflow-y-hidden">
        {/* Re-keyed on the focused node so the entrance animation replays on every drill-in/out. */}
        <div key={focus.id} className="relative" style={{ width: layout.width * scale, height: layout.height * scale }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: layout.width, height: layout.height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
          <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ overflow: 'visible' }}>
            <defs>
              {[
                ['live', ACCENT],
                ['muted', muted],
              ].map(([name, color]) => (
                <marker key={name} id={`flow-arrow-${name}`} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
                </marker>
              ))}
            </defs>
            {edges.map((edge, i) => {
              const done = childById.get(edge.fromId)?.status === 'completed';
              const toRadius = edge.toId === FINAL_ID ? layout.finalSize / 2 : childRadius;
              return (
                <path
                  key={`${edge.fromId}>${edge.toId}`}
                  d={flowEdgePath(edge.from, edge.to, childRadius, toRadius, layout.orientation)}
                  fill="none"
                  stroke={done ? ACCENT : muted}
                  strokeWidth={done ? 3 : 2.5}
                  strokeLinecap="round"
                  strokeDasharray={done ? undefined : '2 8'}
                  markerEnd={`url(#flow-arrow-${done ? 'live' : 'muted'})`}
                  className="bubble-edge"
                  style={{ '--delay': `${80 + i * 40}ms` } as React.CSSProperties}
                />
              );
            })}
          </svg>

          <Bubble
            node={focus}
            at={layout.final}
            size={layout.finalSize}
            focused
            caption={t('roadmap.finalStep')}
            selected={selected.id === focus.id}
            onClick={() => setSelectedId(focus.id)}
            title={t('roadmap.showDetails')}
          />
          {children.map((child, i) => (
            <Bubble
              key={child.id}
              node={child}
              at={here(child.id)}
              size={layout.bubbleSize}
              from={layout.final}
              index={i}
              dragHandlers={drag.handlers(child.id)}
              dragging={drag.live?.id === child.id}
              selected={selected.id === child.id}
              title={selected.id === child.id ? t('roadmap.clickAgainDrag') : t('roadmap.clickPreviewDrag')}
              onClick={() => clickChild(child.id)}
            />
          ))}
          <AddBubble
            at={layout.ghost}
            size={layout.bubbleSize}
            from={layout.final}
            index={children.length}
            label={t('roadmap.addSubGoal')}
            onClick={() => openAddSubGoal(focus)}
          />
          </div>
        </div>
      </div>

      {/* The quick-look preview is pinned to the bottom of the window so it stays in view while you work the flow above it.
          The full card is long: pinned on desktop only — on a phone it would cover the flow, so there it just scrolls. */}
      <div
        className={`z-20 rounded-2xl ${
          selected.id === focus.id
            ? 'mt-4 md:sticky md:bottom-4 md:max-h-[55vh] md:overflow-y-auto'
            : 'sticky bottom-24 md:bottom-4 max-h-[55vh] overflow-y-auto animate-dock-in'
        }`}
      >
        {selected.id === focus.id ? (
          <NodeDetailCard
            node={focus}
            onEdit={() => openEdit(focus)}
            onDelete={() => requestDelete(focus)}
            onAddSubGoal={() => openAddSubGoal(focus)}
            onGoTo={goTo}
            onEditDependencies={() => editDependencies(focus)}
            onMakeSubGoal={focus.kind === 'goal' ? () => openMoveGoal(focus) : undefined}
          />
        ) : (
          <NodePreviewCard
            node={selected}
            onOpen={() => onFocus(selected.id)}
            onOpenChild={onFocus}
            onEdit={() => openEdit(selected)}
            onClose={() => setSelectedId(focus.id)}
            onGoTo={goTo}
            onEditDependencies={() => editDependencies(selected)}
          />
        )}
      </div>
      {dialogs}
    </div>
  );
}
