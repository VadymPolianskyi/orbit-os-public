import { useMemo, useState } from 'react';
import { Milestone, Shuffle, Plus, Orbit, ListTree, Undo2 } from 'lucide-react';
import { useRoadmapData } from '../hooks/useRoadmapData';
import { useContainerSize } from '../hooks/useContainerWidth';
import { applyPathOffset, clampToMap, computeNodePositions, offsetFromDrop, roadmapHeight } from '../hooks/useRoadmapLayout';
import { useNodeDrag } from '../hooks/useNodeDrag';
import { useGoalStore } from '../store/goalStore';
import { useNavStore } from '../store/navStore';
import { findNodePath } from '../utils/roadmapTree';
import { RoadmapPath } from '../components/roadmap/RoadmapPath';
import { BubbleView } from '../components/roadmap/BubbleView';
import { ListView } from '../components/roadmap/ListView';
import { NodePreviewCard } from '../components/roadmap/NodePreviewCard';
import { PathTabs } from '../components/roadmap/PathTabs';
import { PathFormModal } from '../components/roadmap/PathFormModal';
import { ReorderGoalsModal } from '../components/roadmap/ReorderGoalsModal';
import { UnplacedGoalsSection } from '../components/roadmap/UnplacedGoalsSection';
import { DueThisWeekList } from '../components/roadmap/DueThisWeekList';
import { useNodeDialogs } from '../components/roadmap/useNodeDialogs';
import { EmptyState } from '../components/shared/EmptyState';
import { t } from '../i18n';

export function Roadmap() {
  const allGoals = useRoadmapData();
  const storePaths = useGoalStore((s) => s.paths);
  const paths = useMemo(() => [...storePaths].sort((a, b) => a.order - b.order), [storePaths]);
  const storedPathId = useNavStore((s) => s.pathId);
  const setPathId = useNavStore((s) => s.setPathId);
  // The remembered path may have been deleted since — fall back to the first one.
  const activePath = paths.find((p) => p.id === storedPathId) ?? paths[0] ?? null;
  const placedGoals = allGoals.filter((g) => activePath !== null && g.pathId === activePath.id);
  const unplacedGoals = allGoals.filter((g) => g.pathId === undefined);

  const { ref: containerRef, width: containerWidth } = useContainerSize<HTMLDivElement>();
  const view = useNavStore((s) => s.view);
  const setView = useNavStore((s) => s.setView);
  const focusId = useNavStore((s) => s.focusId);
  const setFocusId = useNavStore((s) => s.setFocusId);
  const [showReorder, setShowReorder] = useState(false);
  const [pathForm, setPathForm] = useState<{ edit?: (typeof paths)[number] } | null>(null);
  // The goal whose quick look is open in the dock below the map. First click selects,
  // clicking the selected goal again opens it (splits it into sub-goals).
  const selectedId = useNavStore((s) => s.selectedId);
  const setSelectedId = useNavStore((s) => s.setSelectedId);
  const { dialogs, openAddGoal, openEdit, openDependencies, openMoveGoal } = useNodeDialogs();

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
  const clearPathOffsets = useGoalStore((s) => s.clearPathOffsets);
  const savedPosition = (i: number) => applyPathOffset(positions[i], placedGoals[i].pathOffset, containerWidth);
  const drag = useNodeDrag({
    positionOf: (id) => savedPosition(placedGoals.findIndex((g) => g.id === id)),
    clamp: (p) => clampToMap(p, containerWidth, mapHeight),
    onDrop: (id, at) => {
      const i = placedGoals.findIndex((g) => g.id === id);
      if (i >= 0) updateGoal(id, { pathOffset: offsetFromDrop(positions[i], at, containerWidth) });
    },
  });
  const goalPositions = placedGoals.map((g, i) => (drag.live?.id === g.id ? drag.live.at : savedPosition(i)));
  const hasHandPlaced = placedGoals.some((g) => g.pathOffset !== undefined);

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

  const focusRoot = focusPath?.[0];
  const rootLabel = focusRoot?.kind === 'goal' ? paths.find((p) => p.id === focusRoot.pathId)?.name : undefined;

  const subtitle =
    view === 'list' ? t('roadmap.page.subList') : showBubbles ? t('roadmap.page.subBubbles') : t('roadmap.page.subPath');

  return (
    <div className={`mx-auto ${showPath ? 'max-w-2xl' : 'max-w-4xl'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-5">
        <div className="min-w-0">
          {/* On phones the top bar already says where you are. */}
          <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('roadmap.page.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 md:mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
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
              onClick={() => openAddGoal()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-violet-500 hover:bg-violet-600 active:scale-95 rounded-lg transition-all whitespace-nowrap"
            >
              <Plus size={14} /> {t('roadmap.page.addGoal')}
            </button>
          )}
        </div>
      </div>

      <DueThisWeekList />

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
        <BubbleView path={focusPath} onFocus={handleFocus} rootLabel={rootLabel} />
      ) : (
        <>
          {activePath ? (
            <>
              <PathTabs
                paths={paths}
                activeId={activePath.id}
                onSelect={selectPath}
                onNew={() => setPathForm({})}
                onEdit={(p) => setPathForm({ edit: p })}
                trailing={
                  hasHandPlaced && (
                    <button
                      onClick={() => clearPathOffsets(placedGoals.map((g) => g.id))}
                      title={t('roadmap.page.resetTitle')}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Undo2 size={13} /> {t('roadmap.page.reset')}
                    </button>
                  )
                }
              />
              {placedGoals.length === 0 && (
                <p className="text-center text-sm text-slate-500 dark:text-slate-450 mb-2">
                  {t('roadmap.page.emptyPath', { path: activePath.name })}
                </p>
              )}
              <div ref={containerRef} className="relative w-full" style={{ height: mapHeight }}>
                <RoadmapPath
                  goals={placedGoals}
                  positions={goalPositions}
                  ghostPosition={ghostPosition}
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
              <NodePreviewCard
                node={selectedGoal}
                onOpen={() => setFocusId(selectedGoal.id)}
                onOpenChild={setFocusId}
                onEdit={() => openEdit(selectedGoal)}
                onClose={() => setSelectedId(null)}
                onPlaced={switchToPath}
                onGoTo={goToGoal}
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
