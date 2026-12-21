import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, X, ChevronRight, ChevronUp, ChevronsDownUp, ChevronsUpDown, Clock, CornerDownRight, Eye, EyeOff, GitBranchPlus, ListPlus, Network, Pencil, Plus, Trash2 } from 'lucide-react';
import { TaskCheckbox } from './TaskCheckbox';
import { DueDateBadge } from './DueDateBadge';
import { ImportanceBadge } from './ImportanceBadge';
import { PathMenu } from './PathMenu';
import { useNodeDialogs } from './useNodeDialogs';
import { useTimeLog } from './useTimeLog';
import { formatMeasure } from '../../utils/progress';
import { usesMeasure } from '../../utils/roadmapTree';
import { formatMinutes } from '../../utils/timeStats';
import { withUndo } from '../../utils/undo';
import { useGoalStore } from '../../store/goalStore';
import type { RoadmapGoal, RoadmapNode, RoadmapSubGoal, RoadmapTask } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goals: RoadmapGoal[];
  onOpenInMap: (id: string) => void;
}

type Adding = { parentId: string; kind: 'subgoal' | 'task' };

const INDENT_PX = 22;
const actionButton =
  'p-1 rounded text-slate-300 dark:text-slate-600 hover:text-violet-500 hover:bg-violet-50 hover:dark:bg-violet-400/10 transition-colors disabled:opacity-30 disabled:hover:text-slate-300 disabled:hover:bg-transparent';

const hasChildren = (n: RoadmapNode) => n.subGoals.length > 0 || (n.kind === 'subgoal' && n.tasks.length > 0);

function allIds(goals: RoadmapGoal[]): string[] {
  const out: string[] = [];
  const walk = (n: RoadmapNode) => {
    if (hasChildren(n)) out.push(n.id);
    n.subGoals.forEach(walk);
  };
  goals.forEach(walk);
  return out;
}

/** Every goal, sub-goal and task as one collapsible tree. */
export function ListView({ goals, onOpenInMap }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [hideCompleted, setHideCompleted] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const [adding, setAdding] = useState<Adding | null>(null);
  const { dialogs, openEdit, openAddGoal, requestDelete, openMoveGoal } = useNodeDialogs();
  const { dialog: timeDialog, openLog } = useTimeLog();
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);
  const addSubGoal = useGoalStore((s) => s.addSubGoal);
  const addTask = useGoalStore((s) => s.addTask);
  const cycleTaskStatus = useGoalStore((s) => s.cycleTaskStatus);
  const deleteTask = useGoalStore((s) => s.deleteTask);
  const reorderSubGoals = useGoalStore((s) => s.reorderSubGoals);

  const expandable = useMemo(() => allIds(goals), [goals]);
  const allCollapsed = expandable.length > 0 && expandable.every((id) => collapsed.has(id));

  function toggle(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  // Opens the inline add row under `node`, expanding it first if it was collapsed.
  function startAdding(node: RoadmapNode, kind: Adding['kind']) {
    setAdding({ parentId: node.id, kind });
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.delete(node.id);
      return next;
    });
  }

  function setOverride(node: RoadmapNode, statusOverride: 'completed' | undefined) {
    if (node.kind === 'goal') updateGoal(node.id, { statusOverride });
    else updateSubGoal(node.id, { statusOverride });
  }

  function submitAdd(parent: RoadmapNode, title: string) {
    if (!adding) return;
    if (adding.kind === 'task') addTask(parent.id, { title });
    else if (parent.kind === 'goal') addSubGoal(parent.id, { title });
    else addSubGoal(parent.goalId, { title, parentId: parent.id });
  }

  function move(siblings: RoadmapSubGoal[], id: string, delta: number) {
    const ids = siblings.map((s) => s.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderSubGoals(ids);
  }

  function renderTask(task: RoadmapTask, depth: number) {
    return (
      <div key={task.id} style={{ paddingLeft: depth * INDENT_PX + 28 }}>
        <TaskCheckbox
          task={task}
          onToggle={() => cycleTaskStatus(task.id)}
          onDelete={() => withUndo(t('roadmap.deletedTask', { title: task.title }), () => deleteTask(task.id))}
          onLogTime={() => openLog({ kind: 'task', targetId: task.id, title: task.title })}
        />
      </div>
    );
  }

  // Does the node, or anything under it (sub-goals, tasks), match the search?
  const matchesDeep = (n: RoadmapNode): boolean =>
    n.title.toLowerCase().includes(q) ||
    (n.kind === 'subgoal' && n.tasks.some((t) => t.title.toLowerCase().includes(q))) ||
    n.subGoals.some(matchesDeep);

  function renderNode(node: RoadmapNode, depth: number, siblings: RoadmapSubGoal[] | null, ancestorMatched = false): React.ReactNode {
    if (hideCompleted && node.status === 'completed') return null;
    // While searching, show only the branches that lead to a match — and everything inside a node that matched itself.
    const selfMatched = q !== '' && node.title.toLowerCase().includes(q);
    if (q && !ancestorMatched && !matchesDeep(node)) return null;
    const showAll = ancestorMatched || selfMatched;
    const open = q ? true : !collapsed.has(node.id);
    const expandableNode = hasChildren(node);
    const leaf = node.subGoals.length === 0 && (node.kind === 'goal' || node.tasks.length === 0);
    const closed = node.statusOverride === 'completed';
    const done = node.status === 'completed';
    const index = siblings ? siblings.findIndex((s) => s.id === node.id) : -1;
    const dotClasses = done
      ? 'bg-violet-500 border-violet-500 text-white'
      : node.status === 'in-progress'
        ? 'bg-white dark:bg-slate-900 border-violet-500'
        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600';

    return (
      <div key={node.id}>
        <div
          className="group flex items-center gap-2 py-1.5 pr-2 rounded-lg hover:bg-slate-50 hover:dark:bg-slate-800/40"
          style={{ paddingLeft: depth * INDENT_PX }}
        >
          <button
            onClick={() => expandableNode && toggle(node.id)}
            aria-label={open ? t('roadmap.collapse') : t('roadmap.expand')}
            className={`w-5 flex-shrink-0 text-slate-500 dark:text-slate-450 ${expandableNode ? '' : 'invisible'}`}
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button
            // Only a leaf with nothing underneath can be closed by hand — everything else follows its children.
            onClick={() => leaf && setOverride(node, closed ? undefined : 'completed')}
            disabled={!leaf}
            title={leaf ? (closed ? t('roadmap.reopen') : t('roadmap.markComplete')) : t('roadmap.followsChildren')}
            className={`w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center flex-shrink-0 ${dotClasses} ${leaf ? 'cursor-pointer' : 'cursor-default'}`}
          >
            {done && <Check size={10} strokeWidth={3} />}
          </button>
          <span className="text-base flex-shrink-0">{node.icon ?? (node.kind === 'goal' ? '🎯' : '📌')}</span>
          <button
            onClick={() => openEdit(node)}
            className={`text-left min-w-0 truncate text-sm ${node.kind === 'goal' ? 'font-semibold' : 'font-medium'} ${
              done ? 'line-through text-slate-500 dark:text-slate-450' : 'text-slate-700 dark:text-slate-100'
            }`}
          >
            {node.title}
          </button>
          <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0 ml-1">
            {node.kind === 'goal' && <PathMenu goal={node} variant="compact" />}
            {usesMeasure(node) && (
              <span className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-full">{formatMeasure(node.measure)}</span>
            )}
            {node.minutes > 0 && <span className="text-[11px] text-slate-500 dark:text-slate-450">{formatMinutes(node.minutes)}</span>}
            {node.waitingOn.length > 0 && (
              <span
                title={t('roadmap.waitingOnList', { list: node.waitingOn.map((d) => d.title).join(', ') })}
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400"
              >
                {t('roadmap.waitingOnCount', { count: node.waitingOn.length })}
              </span>
            )}
            {node.tags?.slice(0, 2).map((t) => (
              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400">
                {t}
              </span>
            ))}
            {node.tags && node.tags.length > 2 && <span className="text-[10px] text-slate-500 dark:text-slate-450">+{node.tags.length - 2}</span>}
            <ImportanceBadge importance={node.importance} />
            {!done && <DueDateBadge dueDate={node.targetDate} />}
          </div>
          <div className="flex-1" />
          {(node.taskCount > 0 || done) && (
            <div className="hidden md:flex items-center gap-1.5 w-24 flex-shrink-0">
              <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${done ? 'bg-green-500' : 'bg-violet-500'}`} style={{ width: `${node.progress}%` }} />
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-450 w-8 text-right">{node.progress}%</span>
            </div>
          )}
          <div className="flex items-center flex-shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
            {siblings && (
              <>
                <button disabled={index <= 0} onClick={() => move(siblings, node.id, -1)} title={t('roadmap.moveUp')} className={actionButton}>
                  <ChevronUp size={14} />
                </button>
                <button disabled={index >= siblings.length - 1} onClick={() => move(siblings, node.id, 1)} title={t('roadmap.moveDown')} className={actionButton}>
                  <ChevronDown size={14} />
                </button>
              </>
            )}
            <button onClick={() => startAdding(node, 'subgoal')} title={t('roadmap.addSubGoal')} className={actionButton}>
              <GitBranchPlus size={14} />
            </button>
            {node.kind === 'subgoal' && (
              <button onClick={() => startAdding(node, 'task')} title={t('roadmap.addTask')} className={actionButton}>
                <ListPlus size={14} />
              </button>
            )}
            {node.kind === 'subgoal' && (
              <button onClick={() => openLog({ kind: 'subgoal', targetId: node.id, title: node.title })} title={t('roadmap.logTime')} className={actionButton}>
                <Clock size={14} />
              </button>
            )}
            {node.kind === 'goal' && (
              <button onClick={() => openMoveGoal(node)} title={t('roadmap.makeSubGoal')} className={actionButton}>
                <CornerDownRight size={14} />
              </button>
            )}
            <button onClick={() => onOpenInMap(node.id)} title={t('roadmap.openInMap')} className={actionButton}>
              <Network size={14} />
            </button>
            <button onClick={() => openEdit(node)} title={t('common.edit')} className={actionButton}>
              <Pencil size={14} />
            </button>
            <button onClick={() => requestDelete(node)} title={t('common.delete')} className={`${actionButton} hover:!text-rose-500 hover:!bg-rose-50 hover:dark:!bg-rose-400/10`}>
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {/* Always rendered, so folding animates; `inert` keeps the hidden rows out of the tab order. */}
        <div className="collapsible" data-open={open}>
          <div inert={!open}>
            {node.kind === 'subgoal' &&
              node.tasks
                .filter((t) => !(hideCompleted && t.status === 'completed') && (!q || showAll || t.title.toLowerCase().includes(q)))
                .map((t) => renderTask(t, depth + 1))}
            {node.subGoals.map((child) => renderNode(child, depth + 1, node.subGoals, showAll))}
            {adding?.parentId === node.id && (
              <AddRow
                depth={depth + 1}
                kind={adding.kind}
                onSubmit={(title) => submitAdd(node, title)}
                onClose={() => setAdding(null)}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-3">
        <div className="relative flex-1 min-w-[10rem] max-w-xs">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-450" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder={t('roadmap.filterPlaceholder')}
            aria-label={t('roadmap.filterLabel')}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-lg pl-8 pr-8 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label={t('roadmap.clearFilter')} className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700 hover:dark:text-slate-200">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(expandable))}
            disabled={expandable.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors disabled:opacity-40"
          >
            {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
            {allCollapsed ? t('roadmap.expandAll') : t('roadmap.collapseAll')}
          </button>
          <button
            onClick={() => setHideCompleted((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              hideCompleted ? 'bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800'
            }`}
          >
            {hideCompleted ? <EyeOff size={13} /> : <Eye size={13} />}
            {t('roadmap.hideCompleted')}
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-2">
        {goals.map((g) => renderNode(g, 0, null))}
        {q && !goals.some(matchesDeep) && <p className="px-3 py-6 text-center text-sm text-slate-500 dark:text-slate-450">{t('roadmap.noMatch', { query })}</p>}
        <button
          onClick={() => openAddGoal()}
          className="flex items-center gap-2 w-full px-3 py-2 mt-1 text-sm text-slate-500 dark:text-slate-450 hover:text-violet-500 rounded-lg transition-colors"
        >
          <Plus size={14} /> {t('roadmap.addGoal')}
        </button>
      </div>

      {dialogs}
      {timeDialog}
    </div>
  );
}

function AddRow({ depth, kind, onSubmit, onClose }: { depth: number; kind: 'subgoal' | 'task'; onSubmit: (title: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState('');
  return (
    <div className="flex items-center gap-2 py-1" style={{ paddingLeft: depth * INDENT_PX + 28 }}>
      <Plus size={14} className="text-slate-300 dark:text-slate-600 flex-shrink-0" />
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const title = draft.trim();
            if (title) {
              onSubmit(title);
              setDraft('');
            }
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
        onBlur={() => !draft.trim() && onClose()}
        placeholder={kind === 'task' ? t('roadmap.newTaskRow') : t('roadmap.newSubGoalRow')}
        className="flex-1 text-sm bg-transparent border-none outline-none text-slate-700 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-450 py-1"
      />
    </div>
  );
}
