import { useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Info, Maximize2, Minimize2, Plus, Spline } from 'lucide-react';
import { Bubble, AddBubble } from './Bubble';
import { NodePanel } from './NodePanel';
import { AlignmentGuides, LayoutTools } from './MapTools';
import { mapToolButton } from './mapToolButton';
import { useNodeDialogs } from './useNodeDialogs';
import { useContainerSize } from '../../hooks/useContainerWidth';
import { useGlide } from '../../hooks/useGlide';
import { useMapEscape } from '../../hooks/useMapEscape';
import { useRevealSelected } from '../../hooks/useRevealSelected';
import { useTheme } from '../../hooks/useTheme';
import { useNodeDrag } from '../../hooks/useNodeDrag';
import { useGoalStore } from '../../store/goalStore';
import { toast } from '../../store/toastStore';
import { connectedIds, dependentsClosure, nextUp } from '../../utils/dependencies';
import { applyFlowOffset, clampToStage, computeFlowLayout, estimateLabelLines, flowEdgePath, stageSize, FINAL_ID, type Point } from '../../utils/flowLayout';
import { alignmentGuides, otherPoints, snapToOthers, tidyFlow } from '../../utils/tidy';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import type { SubGoal } from '../../types';
import { t } from '../../i18n';

interface Props {
  /** Root-to-focused chain, goal first. The last entry is the final step the sub-goals lead to. */
  path: RoadmapNode[];
  /** The nodes on the same level as the focused one (itself included), for the previous / next buttons. */
  siblings: RoadmapNode[];
  onFocus: (id: string | null) => void; // null = back to the roadmap itself
  rootLabel?: string; // what the first breadcrumb calls the roadmap — the goal's path name when it's on one
}

const FALLBACK_WIDTH = 800; // before the container has been measured
const MIN_FIT_SCALE = 0.75; // a flow a little wider than its panel shrinks to fit, but not below this — smaller text isn't readable
const MIN_OVERVIEW_SCALE = 0.35; // …unless "Fit to screen" asks to see all of it
const GHOST_ID = '__ghost__';
const ACCENT = '#8b5cf6';

/**
 * The focused goal/sub-goal as the final step of a small flow: its sub-goals are laid out
 * by what they depend on and every one of them leads — through the others — into it.
 * Tap a sub-goal once to select it (its connections light up, a slim panel says what it is),
 * again to open it and see its own steps. Tap the empty map to let go.
 */
export function BubbleView({ path, siblings, onFocus, rootLabel = 'Roadmap' }: Props) {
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
  const leaf = children.length === 0; // nothing to map: its details are the page

  // The bubble the panel is about — nothing, until one is tapped. It belongs to one level: opening another
  // goal starts with a clear map, and going back up selects the bubble we came out of.
  const [selection, setSelection] = useState<{ level: string; id: string } | null>(null);
  const selectedId = selection?.level === focus.id ? selection.id : null;
  const selectedChild = childById.get(selectedId ?? '');
  const selected = selectedChild ?? (selectedId === focus.id && !leaf ? focus : null);
  const select = (id: string | null) => setSelection(id === null ? null : { level: focus.id, id });
  const go = (id: string | null) => {
    setSelection(id !== null && id === parent?.id ? { level: id, id: focus.id } : null);
    setConnecting(null);
    onFocus(id);
  };
  // A dependency chip: a sibling is selected in place, anything else (another goal) is opened.
  const goTo = (id: string) => (childById.has(id) ? select(id) : go(id));

  // Linking two steps by tapping them: the first one, then the one that comes after it.
  const [connecting, setConnecting] = useState<string | null>(null);
  const source = childById.get(connecting ?? '');
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  function connectTo(target: RoadmapNode) {
    if (!source) return;
    if (target.id === source.id) return setConnecting(null);
    const names = { from: source.title, to: target.title };
    const before = target.dependsOn;
    const linked = before?.includes(source.id) ?? false;
    if (!linked && dependentsClosure(children, target.id).has(source.id)) {
      toast(t('roadmap.connect.loop', names));
      return;
    }
    const after = linked ? before!.filter((d) => d !== source.id) : [...(before ?? []), source.id];
    updateSubGoal(target.id, { dependsOn: after.length > 0 ? after : undefined });
    setConnecting(null);
    toast(t(linked ? 'roadmap.connect.removed' : 'roadmap.connect.added', names), {
      action: { label: t('shared.undo'), onClick: () => updateSubGoal(target.id, { dependsOn: before }) },
    });
  }

  function clickChild(child: RoadmapNode) {
    if (drag.ignoreClick()) return;
    if (source) connectTo(child);
    else if (child.id === selectedId) go(child.id);
    else select(child.id);
  }

  useMapEscape(() => {
    if (connecting) setConnecting(null);
    else if (selected) select(null);
    else go(parent?.id ?? null);
  });

  useRevealSelected(selected?.id ?? null);

  const upNext = children.length > 1 ? nextUp(children) : undefined;
  const items = children.map((c) => ({
    id: c.id,
    dependsOn: c.dependencies.map((d) => d.id),
    labelLines: estimateLabelLines(c.title) + (c.id === upNext?.id ? 1 : 0),
  }));
  const layout = computeFlowLayout(items, width || FALLBACK_WIDTH, { finalLabelLines: Math.ceil(estimateLabelLines(focus.title) * 1.15) });
  const childRadius = layout.bubbleSize / 2;

  // Where each bubble rests: the automatic spot, moved by whatever the user dragged it to.
  const setFlowOffsets = useGoalStore((s) => s.setFlowOffsets);
  const orientationKey = layout.orientation === 'horizontal' ? 'h' : 'v';
  const resting = new Map<string, Point>(children.map((c) => [c.id, applyFlowOffset(layout.positions.get(c.id)!, c.flowOffset, layout.orientation)]));
  const all = new Map(resting).set(FINAL_ID, layout.final).set(GHOST_ID, layout.ghost);
  const stage = stageSize(layout, resting.values());

  // Slightly too wide for the panel? Shrink the whole stage to fit instead of hiding the final step off-screen.
  const [fitAll, setFitAll] = useState(false);
  const fits = width === 0 || stage.width * MIN_FIT_SCALE <= width;
  const scale = width > 0 && stage.width > width ? Math.max(fitAll ? MIN_OVERVIEW_SCALE : MIN_FIT_SCALE, width / stage.width) : 1;

  const drag = useNodeDrag({
    scale,
    positionOf: (id) => resting.get(id)!,
    clamp: (p, id) => clampToStage(snapToOthers(p, otherPoints(all, id)), { ...stage, bubbleSize: layout.bubbleSize }),
    onDrop: (id, at) => updateSubGoal(id, { flowOffset: offsetFrom(id, at) }),
  });
  function offsetFrom(id: string, at: Point): SubGoal['flowOffset'] {
    const auto = layout.positions.get(id)!;
    const dx = Math.round(at.x - auto.x);
    const dy = Math.round(at.y - auto.y);
    return dx === 0 && dy === 0 ? undefined : { dx, dy, o: orientationKey };
  }
  const targets = drag.live ? new Map(all).set(drag.live.id, drag.live.at) : all;
  const shown = useGlide(targets, `${focus.id}:${width}`, drag.live?.id);
  const here = (id: string): Point => shown.get(id) ?? targets.get(id)!;
  const guides = drag.live ? alignmentGuides(drag.live.at, otherPoints(all, drag.live.id)) : null;

  const handPlaced = new Set(children.filter((c) => c.flowOffset?.o === orientationKey).map((c) => c.id));
  /** Moves several bubbles at once, and offers to take it back. */
  function rearrange(offsets: Map<string, SubGoal['flowOffset']>, message: string) {
    const before = new Map([...offsets.keys()].map((id) => [id, childById.get(id)?.flowOffset]));
    setFlowOffsets(offsets);
    toast(message, { action: { label: t('shared.undo'), onClick: () => setFlowOffsets(before) } });
  }
  function tidyUp() {
    const offsets = new Map<string, SubGoal['flowOffset']>();
    if (handPlaced.size > 0) {
      for (const [id, at] of tidyFlow(items, layout, resting, handPlaced)) {
        const was = resting.get(id)!;
        if (Math.round(at.x - was.x) !== 0 || Math.round(at.y - was.y) !== 0) offsets.set(id, offsetFrom(id, at));
      }
    }
    if (offsets.size === 0) toast(t('roadmap.tidy.already'));
    else rearrange(offsets, t('roadmap.tidy.done'));
  }

  const edges = layout.ghostEdge ? [...layout.edges, layout.ghostEdge] : layout.edges;
  const highlighted = connecting ?? selectedChild?.id;
  const lit = highlighted ? connectedIds(children, highlighted) : null;

  const index = siblings.findIndex((s) => s.id === focus.id);
  const previous = siblings[index - 1];
  const following = siblings[index + 1];
  const panel = (node: RoadmapNode) => ({
    node,
    onOpenChild: go,
    onGoTo: goTo,
    onEdit: () => openEdit(node),
    onDelete: () => requestDelete(node),
    onAddSubGoal: () => openAddSubGoal(node),
    onEditDependencies: () => openDependencies(node),
    onMakeSubGoal: node.kind === 'goal' ? () => openMoveGoal(node) : undefined,
  });

  return (
    <div>
      {/* Stays in reach while a tall map scrolls under it. */}
      <div className="md:sticky md:top-0 z-20 -mx-2 px-2 py-2 mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur">
        <button onClick={() => go(parent?.id ?? null)} className={`${mapToolButton} !text-sm`}>
          <ArrowLeft size={15} /> {t('roadmap.back')}
        </button>
        <nav className="flex flex-wrap items-center gap-0.5 min-w-0 text-slate-500 dark:text-slate-450">
          <button onClick={() => go(null)} className="py-1 hover:text-violet-500 transition-colors">
            {rootLabel}
          </button>
          {path.map((n, i) => (
            <span key={n.id} className="flex items-center gap-0.5 min-w-0">
              <ChevronRight size={13} className="flex-shrink-0" />
              {i === path.length - 1 ? (
                <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{n.title}</span>
              ) : (
                <button onClick={() => go(n.id)} className="py-1 hover:text-violet-500 transition-colors truncate max-w-[10rem]">
                  {n.title}
                </button>
              )}
            </span>
          ))}
        </nav>
        {siblings.length > 1 && (
          <div className="flex items-center text-xs text-slate-500 dark:text-slate-450">
            {([[previous, 'roadmap.previous', ChevronLeft], [following, 'roadmap.next', ChevronRight]] as const).map(([sibling, label, Icon], i) => (
              <span key={label} className="flex items-center">
                {i === 1 && <span className="tabular-nums whitespace-nowrap">{t('roadmap.siblings', { index: index + 1, count: siblings.length })}</span>}
                <button
                  onClick={() => sibling && go(sibling.id)}
                  disabled={!sibling}
                  title={sibling && t(label, { title: sibling.title })}
                  aria-label={t(label, { title: sibling?.title ?? '' })}
                  className={`${mapToolButton} !px-1.5 disabled:opacity-30`}
                >
                  <Icon size={16} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center flex-wrap gap-0.5">
          {!fits && (
            <button onClick={() => setFitAll((v) => !v)} aria-pressed={fitAll} className={mapToolButton}>
              {fitAll ? <Maximize2 size={14} /> : <Minimize2 size={14} />} {fitAll ? t('roadmap.fit.off') : t('roadmap.fit.on')}
            </button>
          )}
          {children.length > 1 && (
            <LayoutTools
              onTidy={tidyUp}
              canReset={handPlaced.size > 0}
              onReset={() => rearrange(new Map([...handPlaced].map((id) => [id, undefined])), t('roadmap.layoutReset'))}
            />
          )}
          {!leaf && (
            <button onClick={() => select(selectedId === focus.id ? null : focus.id)} aria-pressed={selectedId === focus.id} className={mapToolButton}>
              <Info size={14} /> {t('roadmap.details')}
            </button>
          )}
          <button
            onClick={() => openAddSubGoal(focus)}
            className={`${mapToolButton} ml-1 !text-violet-600 dark:!text-violet-300 border border-violet-200 dark:border-violet-500/40`}
          >
            <Plus size={14} /> {t('roadmap.addSubGoal')}
          </button>
        </div>
        {source && (
          <div role="status" className="basis-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm bg-violet-500 text-white animate-fade-in">
            <Spline size={16} className="flex-shrink-0" />
            <span className="flex-1">{t('roadmap.connect.hint', { title: source.title })}</span>
            <button onClick={() => setConnecting(null)} className="px-2 py-1 rounded-lg text-xs font-medium bg-white/20 hover:bg-white/30 transition-colors">
              {t('common.cancel')}
            </button>
          </div>
        )}
      </div>

      {leaf && (
        <div className="mb-4 max-w-3xl mx-auto">
          <NodePanel {...panel(focus)} />
        </div>
      )}

      {/* The stage is only wider than this box when there are too many steps to fit — then it scrolls sideways. */}
      <div
        ref={ref}
        className="w-full overflow-x-auto overflow-y-hidden"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button') || drag.ignoreClick()) return;
          select(null); // a tap on the empty map
        }}
      >
        {/* Re-keyed on the focused node so the entrance animation replays on every drill-in/out. */}
        <div key={focus.id} className="relative" style={{ width: stage.width * scale, height: stage.height * scale }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: stage.width, height: stage.height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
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
              const from = childById.get(edge.fromId);
              const done = from?.status === 'completed';
              const toRadius = edge.toId === FINAL_ID ? layout.finalSize / 2 : childRadius;
              // On the selected step's chain; a line into the final step counts when it leaves from that chain.
              const onChain = lit !== null && lit.has(edge.fromId) && (edge.toId === FINAL_ID || lit.has(edge.toId));
              const d = flowEdgePath(here(edge.fromId), here(edge.toId), childRadius, toRadius, layout.orientation);
              const flowing = onChain || from?.status === 'in-progress' || edge.toId === upNext?.id;
              return (
                <g key={`${edge.fromId}>${edge.toId}`} className="transition-opacity duration-300" style={{ opacity: lit && !onChain ? 0.2 : 1 }}>
                  <g className="bubble-edge" style={{ '--delay': `${80 + i * 40}ms` } as React.CSSProperties}>
                  <path
                    d={d}
                    fill="none"
                    stroke={done || onChain ? ACCENT : muted}
                    strokeWidth={done || onChain ? 3 : 2.5}
                    strokeLinecap="round"
                    strokeDasharray={done ? undefined : '2 8'}
                    markerEnd={`url(#flow-arrow-${done || onChain ? 'live' : 'muted'})`}
                  />
                  {flowing && <path d={d} fill="none" stroke="#c4b5fd" strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 18" className="edge-flow" />}
                  </g>
                </g>
              );
            })}
          </svg>
          {guides && <AlignmentGuides {...guides} />}

          <Bubble
            node={focus}
            at={layout.final}
            size={layout.finalSize}
            focused
            caption={t('roadmap.finalStep')}
            selected={selected?.id === focus.id}
            onClick={() => !leaf && !source && select(selectedId === focus.id ? null : focus.id)}
            title={leaf ? undefined : t('roadmap.showDetails')}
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
              selected={highlighted === child.id}
              dimmed={lit !== null && !connecting && !lit.has(child.id)}
              next={child.id === upNext?.id}
              caption={child.id === upNext?.id ? t('roadmap.nextUp') : undefined}
              title={selectedId === child.id ? t('roadmap.clickAgainDrag') : t('roadmap.clickPreviewDrag')}
              onClick={() => clickChild(child)}
            />
          ))}
          <AddBubble
            at={here(GHOST_ID)}
            size={layout.bubbleSize}
            from={layout.final}
            index={children.length}
            label={t('roadmap.addSubGoal')}
            onClick={() => openAddSubGoal(focus)}
          />
          </div>
        </div>
      </div>

      {selected && !connecting && (
        <div className="sticky bottom-24 md:bottom-4 z-20 mt-4 mx-auto max-w-3xl animate-dock-in">
          <NodePanel
            {...panel(selected)}
            onOpen={selectedChild && (() => go(selectedChild.id))}
            onConnect={selectedChild && children.length > 1 ? () => setConnecting(selectedChild.id) : undefined}
            onClose={() => select(null)}
          />
        </div>
      )}
      {dialogs}
    </div>
  );
}
