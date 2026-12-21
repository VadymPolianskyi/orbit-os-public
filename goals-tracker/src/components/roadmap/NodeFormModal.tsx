import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { TagInput } from './TagInput';
import { DependencyPicker } from './DependencyPicker';
import { MeasureEditor } from './MeasureEditor';
import { useDependencyOptions, type DependencySubject } from './useDependencyOptions';
import { useGoalStore } from '../../store/goalStore';
import { IMPORTANCE_LEVELS } from '../../utils/importance';
import type { RoadmapNode } from '../../hooks/useRoadmapData';
import type { Importance, Measure, Status } from '../../types';
import { t } from '../../i18n';

const EMOJI_OPTIONS = [
  '🎯', '🚀', '📚', '💪', '💰', '🏡', '🌱', '🎨', '✈️', '🧠', '❤️', '🏆',
  '💼', '📈', '🎓', '🏋️', '🧘', '🍎', '🚴', '🏊', '⛰️', '🎵', '📷', '🖥️',
  '🎮', '📱', '🛠️', '🧩', '🔬', '🌍', '⭐', '🔥', '💎', '🎁', '📝', '🎤',
  '🎬', '🥇', '🍀', '🏄', '🚗', '🏦', '🤝', '🕊️', '🌈', '☀️', '🌙', '📸', '📌',
];
const COLOR_OPTIONS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#6366f1'];
const STATUS_OPTIONS = [
  { value: '', key: 'roadmap.status.auto' },
  { value: 'not-started', key: 'roadmap.status.notStarted' },
  { value: 'in-progress', key: 'roadmap.status.inProgress' },
  { value: 'completed', key: 'roadmap.status.completed' },
] as const satisfies readonly { value: Status | ''; key: string }[];

/** What the popup is doing: creating a goal, creating under a parent, or editing an existing node. */
export type NodeFormTarget =
  | { mode: 'add-goal'; pathId?: string } // pathId: pre-select the path the goal goes on
  | { mode: 'add-subgoal'; parent: RoadmapNode }
  | { mode: 'edit'; node: RoadmapNode };

const inputClass =
  'w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500';
const FORM_ID = 'node-form';
const labelClass = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';

interface Props {
  target: NodeFormTarget;
  onClose: () => void;
}

export function NodeFormModal({ target, onClose }: Props) {
  const addGoal = useGoalStore((s) => s.addGoal);
  const updateGoal = useGoalStore((s) => s.updateGoal);
  const addSubGoal = useGoalStore((s) => s.addSubGoal);
  const updateSubGoal = useGoalStore((s) => s.updateSubGoal);

  const editing = target.mode === 'edit' ? target.node : null;
  const isGoal = target.mode === 'add-goal' || editing?.kind === 'goal';

  const [title, setTitle] = useState(editing?.title ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [importance, setImportance] = useState<Importance | undefined>(editing?.importance);
  const [statusOverride, setStatusOverride] = useState<Status | undefined>(editing?.statusOverride);
  const [targetDate, setTargetDate] = useState(editing?.targetDate ?? '');
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [icon, setIcon] = useState(editing?.icon ?? (isGoal ? '🎯' : '📌'));
  const [color, setColor] = useState<string | undefined>(editing?.color);
  const storePaths = useGoalStore((s) => s.paths);
  const placeOnPath = useGoalStore((s) => s.placeOnPath);
  const removeFromPath = useGoalStore((s) => s.removeFromPath);
  const paths = useMemo(() => [...storePaths].sort((a, b) => a.order - b.order), [storePaths]);
  const originalPathId = editing?.kind === 'goal' ? editing.pathId : target.mode === 'add-goal' ? target.pathId : undefined;
  const [pathId, setPathId] = useState<string | undefined>(originalPathId);
  const [dependsOn, setDependsOn] = useState<string[]>(editing?.dependsOn ?? []);
  const [measure, setMeasure] = useState<Measure | undefined>(editing?.kind === 'subgoal' ? editing.measure : undefined);
  // Open straight away when the node already has something in the hidden fields.
  const [more, setMore] = useState(
    () => !!editing && (editing.statusOverride !== undefined || !!editing.targetDate || !!editing.tags?.length || editing.color !== undefined)
  );
  const depSubject = useMemo<DependencySubject>(
    () => editing ?? (target.mode === 'add-subgoal' ? { parent: target.parent } : 'goal'),
    [editing, target]
  );
  const depOptions = useDependencyOptions(depSubject);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    const data = {
      title: t,
      description: description.trim() || undefined,
      importance,
      statusOverride,
      targetDate: targetDate || undefined,
      tags: tags.length > 0 ? tags : undefined,
      icon,
      color,
    };

    const goalData = { ...data, dependsOn: dependsOn.length > 0 ? dependsOn : undefined };
    const subGoalData = { ...goalData, measure };

    if (target.mode === 'add-goal') {
      const id = addGoal(goalData);
      if (pathId) placeOnPath(id, pathId);
    } else if (target.mode === 'add-subgoal') {
      const parent = target.parent;
      if (parent.kind === 'goal') addSubGoal(parent.id, subGoalData);
      else addSubGoal(parent.goalId, { ...subGoalData, parentId: parent.id });
    } else if (target.node.kind === 'goal') {
      updateGoal(target.node.id, goalData);
      if (pathId !== originalPathId) {
        if (pathId) placeOnPath(target.node.id, pathId);
        else removeFromPath(target.node.id);
      }
    } else {
      updateSubGoal(target.node.id, subGoalData);
    }
    onClose();
  }

  const heading = target.mode === 'edit' ? t(isGoal ? 'roadmap.form.editGoal' : 'roadmap.form.editSubGoal') : t(isGoal ? 'roadmap.form.addGoal' : 'roadmap.form.addSubGoal');

  return (
    <Modal
      title={heading}
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!title.trim()}
            className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {target.mode === 'edit' ? t('roadmap.form.saveChanges') : t(isGoal ? 'roadmap.form.addGoal' : 'roadmap.form.addSubGoal')}
          </button>
        </div>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4">
        {target.mode === 'add-subgoal' && (
          <p className="text-xs text-slate-500 dark:text-slate-450">
            {t('roadmap.form.inside')} <span className="font-medium text-slate-600 dark:text-slate-300">{target.parent.icon} {target.parent.title}</span>
          </p>
        )}
        <div>
          <label className={labelClass}>{t('roadmap.form.title')}</label>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isGoal ? t('roadmap.form.titleGoalPh') : t('roadmap.form.titleSubPh')}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>{t('roadmap.form.description')}</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder={t('roadmap.form.optional')}
            className={`${inputClass} resize-y`}
          />
        </div>
        <div>
          <label className={labelClass}>{t('roadmap.form.priority')}</label>
          <div className="flex flex-wrap gap-1.5">
            {[{ value: undefined, label: t('roadmap.form.none') }, ...IMPORTANCE_LEVELS].map((o) => (
              <button
                type="button"
                key={o.label}
                onClick={() => setImportance(o.value)}
                className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                  importance === o.value
                    ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400 font-medium'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        {isGoal && (
          <div>
            <label className={labelClass}>{t('roadmap.form.path')}</label>
            <select value={pathId ?? ''} onChange={(e) => setPathId(e.target.value || undefined)} className={inputClass}>
              <option value="">{t('roadmap.form.noPath')}</option>
              {paths.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.icon ? `${p.icon} ` : ''}{p.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">{t('roadmap.form.pathsHint')}</p>
          </div>
        )}
        <div>
          <label className={labelClass}>{t('roadmap.form.dependsOn')}</label>
          <DependencyPicker
            options={depOptions}
            value={dependsOn}
            onChange={setDependsOn}
            emptyText={isGoal ? t('roadmap.form.noOtherGoals') : t('roadmap.form.noOtherSubs')}
          />
          <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">
            {isGoal ? t('roadmap.form.depsGoalHint') : t('roadmap.form.depsSubHint')}
          </p>
        </div>
        {!isGoal && (
          <div>
            <label className={labelClass}>{t('roadmap.form.counter')}</label>
            <MeasureEditor value={measure} onChange={setMeasure} />
            <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">{t('roadmap.form.counterHint')}</p>
          </div>
        )}
        {/* Everything that's rarely touched hides behind one tap, so the form opens short. */}
        <div>
          <button
            type="button"
            onClick={() => setMore((v) => !v)}
            aria-expanded={more}
            aria-controls="node-form-more"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-violet-500 transition-colors"
          >
            <ChevronRight size={15} className={`transition-transform duration-200 ${more ? 'rotate-90' : ''}`} />
            {t('roadmap.form.more')}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-450">{t('roadmap.form.moreHint')}</span>
          </button>
          <div id="node-form-more" className="collapsible" data-open={more}>
            <div inert={!more}>
              <div className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>{t('roadmap.form.status')}</label>
                  <select
                    value={statusOverride ?? ''}
                    onChange={(e) => setStatusOverride((e.target.value || undefined) as Status | undefined)}
                    className={inputClass}
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {t(o.key)}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">{t('roadmap.form.statusHint')}</p>
                </div>
                <div>
                  <label className={labelClass}>{t('roadmap.form.targetDate')}</label>
                  <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className={inputClass} />
                  <p className="text-xs text-slate-500 dark:text-slate-450 mt-1">{t('roadmap.form.targetHint')}</p>
                </div>
              </div>
              <div>
                <label className={labelClass}>{t('roadmap.form.tags')}</label>
                <TagInput value={tags} onChange={setTags} />
              </div>
              <div>
                <label className={labelClass}>{t('roadmap.form.icon')}</label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  {EMOJI_OPTIONS.map((e) => (
                    <button
                      type="button"
                      key={e}
                      onClick={() => setIcon(e)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-colors flex-shrink-0 ${
                        icon === e ? 'bg-violet-100 dark:bg-violet-400/20 ring-2 ring-violet-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>{t('roadmap.form.color')}</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setColor(undefined)}
                    className={`w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs text-slate-400 ${
                      color === undefined ? 'border-violet-500' : 'border-slate-200 dark:border-slate-700'
                    }`}
                    title={t('roadmap.form.default')}
                  >
                    —
                  </button>
                  {COLOR_OPTIONS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setColor(c)}
                      className={`w-7 h-7 rounded-full border-2 ${color === c ? 'border-white dark:border-slate-950 ring-2 ring-violet-400' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
