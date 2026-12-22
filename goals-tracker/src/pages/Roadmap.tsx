import { useMemo, useState } from 'react';
import { Milestone, Shuffle, Plus, Orbit, ListTree } from 'lucide-react';
import { useRoadmapData } from '../hooks/useRoadmapData';
import { useContainerSize } from '../hooks/useContainerWidth';
import { useGlide } from '../hooks/useGlide';
import { useMapEscape } from '../hooks/useMapEscape';
import { useRevealSelected } from '../hooks/useRevealSelected';
import { useVisiblePaths } from '../hooks/useVisiblePaths';
import { applyPathOffset, clampToMap, computeNodePositions, offsetFromDrop, roadmapHeight } from '../hooks/useRoadmapLayout';
import { useNodeDrag } from '../hooks/useNodeDrag';
import { useGoalStore } from '../store/goalStore';
import { useNavStore } from '../store/navStore';
import { toast } from '../store/toastStore';
import { findNodePath } from '../utils/roadmapTree';
import { resolveActivePath } from '../utils/paths';
import { alignmentGuides, otherPoints, snapToOthers, tidyPath } from '../utils/tidy';
import { AlignmentGuides, LayoutTools } from '../components/roadmap/MapTools';
import { RoadmapPath } from '../components/roadmap/RoadmapPath';
import { BubbleView } from '../components/roadmap/BubbleView';
import { ListView } from '../components/roadmap/ListView';
import { NodePanel } from '../components/roadmap/NodePanel';
import { PathTabs } from '../components/roadmap/PathTabs';
import { PathFormModal } from '../components/roadmap/PathFormModal';
import { ReorderGoalsModal } from '../components/roadmap/ReorderGoalsModal';
import { UnplacedGoalsSection } from '../components/roadmap/UnplacedGoalsSection';
import { DueThisWeekList } from '../components/roadmap/DueThisWeekList';
import { useNodeDialogs } from '../components/roadmap/useNodeDialogs';
import { EmptyState } from '../components/shared/EmptyState';
import type { Goal } from '../types';
import { t } from '../i18n';

const GHOST_ID = '__ghost__';

export function Roadmap() {
  const allGoals = useRoadmapData();
  const paths = useVisiblePaths();
  const storedPathId = useNavStore((s) => s.pathId);
  const setPathId = useNavStore((s) => s.setPathId);
  const pathChosen = useNavStore((s) => s.pathChosen);
  const activePath = resolveActivePath(paths, allGoals, storedPathId, pathChosen);
  const placedGoals = allGoals.filter((g) => activePath !== null && g.pathId === activePath.id);
  const goalCounts = new Map(paths.map((p) => [p.id, allGoals.filter((g) => g.pathId === p.id).length]));
  const unplacedGoals = allGoals.filter((g) => g.pathId === undefined);

  const { ref: containerRef, width: containerWidth } = useContainerSize<HTMLDivElement>();
  const view = useNavStore((s) => s.view);
  const setView = useNavStore((s) => s.setView);
  const focusId = useNavStore((s) => s.focusId);
  const setFocusId = useNavStore((s) => s.setFocusId);
  const [showReorder, setShowReorder] = useState(false);
  const [pathForm, setPathForm] = useState<{ edit?: (typeof paths)[number] } | null>(null);
  // The goal the slim panel under the map is about. First tap selects, tapping the selected
  // goal again opens it (splits it into sub-goals).
  const selectedId = useNavStore((s) => s.selectedId);
  const setSelectedId = useNavStore((s) => s.setSelectedId);
  const { dialogs, openAddGoal, openAddSubGoal, openEdit, requestDelete, openDependencies, openMoveGoal } = useNodeDialogs();

  // Root-to-node chain of the bubble being split. A focus id whose node has
  // since been deleted resolves to null and falls back to the plain roadmap.
  const focusPath = useMemo(() => (focusId ? findNodePath(allGoals, focusId) : null), [allGoals, focusId]);
  const selectedGoal = allGoals.find((g) => g.id === selectedId) ?? null;
  const showBubbles = view === 'map' && focusPath !== null;
  const showPath = view === 'map' && focusPath === null;

  const mapHeight = roadmapHeight(placedGoals.length + 1);
  const positions = computeNodePositions(placedGoals.length + 1, containerWidth); // +1 slot for the ghost "add" node
  const ghostPosition = positions[placedGoals.length];

  // Goals can be dragged off their automatic spot; the saved offset is applied on top of the layout.
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const setPathOffsets = useGoalStore((s) => s.setPathOffsets);
  const resting = placedGoals.map((g, i) => applyPathOffset(positions[i], g.pathOffset, containerWidth));
  const all = new Map(placedGoals.map((g, i) => [g.id, resting[i]])).set(GHOST_ID, ghostPosition);
  const drag = useNodeDrag({
    positionOf: (id) => all.get(id)!,
    clamp: (p, id) => clampToMap(snapToOthers(p, otherPoints(all, id)), containerWidth, mapHeight),
    onDrop: (id, at) => {
      const i = placedGoals.findIndex((g) => g.id === id);
      if (i >= 0) updateGoal(id, { pathOffset: offsetFromDrop(positions[i], at, containerWidth) });
    },
  });
  const targets = drag.live ? new Map(all).set(drag.live.id, drag.live.at) : all;
  const shown = useGlide(targets, `${activePath?.id}:${containerWidth}`, drag.live?.id);
  const here = (id: string) => shown.get(id) ?? targets.get(id)!;
  const guides = drag.live ? alignmentGuides(drag.live.at, otherPoints(all, drag.live.id)) : null;

  const handPlaced = placedGoals.filter((g) => g.pathOffset !== undefined);
  /** Moves several goals at once, and offers to take it back. */
  function rearrange(offsets: Map<string, Goal['pathOffset']>, message: string) {
    const before = new Map([...offsets.keys()].map((id) => [id, placedGoals.find((g) => g.id === id)?.pathOffset]));
    setPathOffsets(offsets);
    toast(message, { action: { label: t('shared.undo'), onClick: () => setPathOffsets(before) } });
  }
  function tidyUp() {
    const tidy = tidyPath(positions.slice(0, placedGoals.length), resting, containerWidth);
    const offsets = new Map<string, Goal['pathOffset']>();
    placedGoals.forEach((g, i) => {
      if (!g.pathOffset || Math.hypot(tidy[i].x - resting[i].x, tidy[i].y - resting[i].y) < 1) return;
      const offset = offsetFromDrop(positions[i], tidy[i], containerWidth);
      offsets.set(g.id, offset.fx === 0 && offset.dy === 0 ? undefined : offset);
    });
    if (offsets.size === 0) toast(t('roadmap.tidy.already'));
    else rearrange(offsets, t('roadmap.tidy.done'));
  }

  // In the bubble view Esc is handled there: it knows what's selected.
  useMapEscape(() => {
    if (showPath) setSelectedId(null);
  });

  function clickGoal(id: string) {
    if (drag.ignoreClick()) return;
    if (id === selectedId) setFocusId(id);
    else setSelectedId(id);
  }

  // Select a goal from someone's dependency list, switching to its path tab if it's on another.
  function goToGoal(id: string) {
    const pathId = allGoals.find((g) => g.id === id)?.pathId;
    if (pathId) switchToPath(pathId);
    setSelectedId(id);
  }

  // Leaving the bubble view re-selects the goal we came out of, so it's still highlighted
  // and its quick look is waiting where we left it.
  function handleFocus(id: string | null) {
    if (id === null && focusPath) setSelectedId(focusPath[0].id);
    setFocusId(id);
  }

  function selectPath(id: string) {
    setSelectedId(null);
    switchToPath(id);
  }

  // Switch the map to a path without dropping the selection (used when a goal is moved there).
  const switchToPath = setPathId;

  function openInMap(id: string) {
    const pathId = allGoals.find((g) => g.id === id)?.pathId;
    if (pathId) selectPath(pathId);
    setFocusId(id);
    setView('map');
  }

  useRevealSelected(showPath ? selectedId : null);

  // What the previous / next buttons step through: the sub-goals beside it, or the goals on the same path.
  const focused = focusPath?.at(-1);
  const siblings = focused === undefined ? [] : (focusPath?.at(-2)?.subGoals ?? allGoals.filter((g) => g.pathId === (focused.kind === 'goal' ? focused.pathId : undefined)));

  const focusRoot = focusPath?.[0];
  const rootLabel = focusRoot?.kind === 'goal' ? paths.find((p) => p.id === focusRoot.pathId)?.name : undefined;

  const subtitle =
    view === 'list' ? t('roadmap.page.subList') : showBubbles ? t('roadmap.page.subBubbles') : t('roadmap.page.subPath');

  return (
    <div className={`mx-auto ${showPath ? 'max-w-2xl' : showBubbles ? 'max-w-6xl' : 'max-w-4xl'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-5">
        <div className="min-w-0">
          {/* On phones the top bar already says where you are. */}
          <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('roadmap.page.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 md:mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div role="group" aria-label={t('roadmap.page.view')} className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
            {([['map', t('roadmap.page.map'), Orbit], ['list', t('roadmap.page.list'), ListTree]] as const).map(([value, label, Icon]) => (
              <button
                key={value}
                onClick={() => setView(value)}
                aria-pressed={view === value}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium rounded-md transition-colors ${
                  view === value ? 'bg-white dark:bg-slate-700 text-violet-600 dark:text-violet-300' : 'text-slate-600 dark:text-slate-300 hover:text-slate-700 hover:dark:text-slate-200'
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          {showPath && placedGoals.length > 1 && (
            <button
              onClick={() => setShowReorder(true)}
              aria-label={t('roadmap.reorder.title')}
              title={t('roadmap.reorder.title')}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
            >
              <Shuffle size={14} /> <span className="hidden sm:inline">{t('roadmap.page.reorder')}</span>
            </button>
          )}
          {(allGoals.length > 0 || paths.length > 0) && (
            <button
              onClick={() => openAddGoal(showPath ? activePath?.id : undefined)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-violet-500 hover:bg-violet-600 active:scale-95 rounded-lg transition-all whitespace-nowrap"
            >
              <Plus size={14} /> {t('roadmap.page.addGoal')}
            </button>
          )}
        </div>
      </div>

      {/* Inside a goal the map gets the room. */}
      {!showBubbles && <DueThisWeekList />}

      {allGoals.length === 0 && paths.length === 0 ? (
        <div className="relative">
          <svg aria-hidden className="absolute inset-x-0 top-0 mx-auto opacity-40 dark:opacity-20 pointer-events-none" width="240" height="220" viewBox="0 0 240 220">
            <path d="M 60 20 C 60 70, 180 70, 180 120 C 180 170, 60 170, 60 210" fill="none" stroke="#cbd5e1" strokeWidth={3} strokeDasharray="2 10" strokeLinecap="round" />
            <circle cx="60" cy="20" r="8" className="fill-slate-300 dark:fill-slate-700" />
            <circle cx="180" cy="120" r="8" className="fill-slate-300 dark:fill-slate-700" />
            <circle cx="60" cy="210" r="8" className="fill-slate-300 dark:fill-slate-700" />
          </svg>
          <EmptyState
            icon={<Milestone size={40} />}
            title={t('roadmap.page.emptyTitle')}
            description={t('roadmap.page.emptyDesc')}
            action={
              <button onClick={() => openAddGoal()} className="px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-600 text-white text-sm font-medium transition-colors">
                {t('roadmap.page.addFirst')}
              </button>
            }
          />
        </div>
      ) : view === 'list' ? (
        <ListView goals={allGoals} onOpenInMap={openInMap} />
      ) : focusPath ? (
        <BubbleView path={focusPath} siblings={siblings} onFocus={handleFocus} rootLabel={rootLabel} />
      ) : (
        <>
          {activePath ? (
            <>
              <div className="md:sticky md:top-0 z-20 -mx-2 px-2 py-2 mb-2 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur">
              <PathTabs
                paths={paths}
                counts={goalCounts}
                activeId={activePath.id}
                onSelect={selectPath}
                onNew={() => setPathForm({})}
                onEdit={(p) => setPathForm({ edit: p })}
                trailing={
                  placedGoals.length > 1 && (
                    <LayoutTools
                      onTidy={tidyUp}
                      canReset={handPlaced.length > 0}
                      onReset={() => rearrange(new Map(handPlaced.map((g) => [g.id, undefined])), t('roadmap.layoutReset'))}
                    />
                  )
                }
              />
              </div>
              {placedGoals.length === 0 && (
                <p className="text-center text-sm text-slate-500 dark:text-slate-450 mb-2">
                  {t('roadmap.page.emptyPath', { path: activePath.name })}
                </p>
              )}
              <div
                ref={containerRef}
                className="relative w-full"
                style={{ height: mapHeight }}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest('button') && !drag.ignoreClick()) setSelectedId(null); // a tap on the empty map
                }}
              >
                {guides && <AlignmentGuides {...guides} />}
                <RoadmapPath
                  goals={placedGoals}
                  positions={placedGoals.map((g) => here(g.id))}
                  ghostPosition={here(GHOST_ID)}
                  selectedId={selectedId}
                  onClickGoal={clickGoal}
                  dragHandlers={drag.handlers}
                  draggingId={drag.live?.id ?? null}
                  onAddGoal={() => openAddGoal(activePath.id)}
                />
              </div>
            </>
          ) : (
            <div className="text-center py-10 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
                {t('roadmap.page.pathsIntro')}
              </p>
              <button onClick={() => setPathForm({})} className="px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-600 text-white text-sm font-medium transition-colors">
                {t('roadmap.page.firstPath')}
              </button>
            </div>
          )}
          <UnplacedGoalsSection goals={unplacedGoals} selectedId={selectedId} onClickGoal={clickGoal} />
          {selectedGoal && (
            // Pinned to the bottom of the window while you scroll the map, so a goal's steps stay in view.
            <div className="sticky bottom-24 md:bottom-4 z-20 mt-6 animate-dock-in">
              <NodePanel
                node={selectedGoal}
                onOpen={() => setFocusId(selectedGoal.id)}
                onOpenChild={setFocusId}
                onClose={() => setSelectedId(null)}
                onGoTo={goToGoal}
                onPlaced={switchToPath}
                onEdit={() => openEdit(selectedGoal)}
                onDelete={() => requestDelete(selectedGoal)}
                onAddSubGoal={() => openAddSubGoal(selectedGoal)}
                onEditDependencies={() => openDependencies(selectedGoal)}
                onMakeSubGoal={() => openMoveGoal(selectedGoal)}
              />
            </div>
          )}
        </>
      )}

      {showReorder && <ReorderGoalsModal goals={placedGoals} onClose={() => setShowReorder(false)} />}
      {pathForm && (
        <PathFormModal
          path={pathForm.edit}
          onClose={() => setPathForm(null)}
          onSaved={(id) => !pathForm.edit && selectPath(id)}
        />
      )}
      {dialogs}
    </div>
  );
}
