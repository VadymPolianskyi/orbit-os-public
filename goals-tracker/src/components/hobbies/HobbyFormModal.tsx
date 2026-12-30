import { useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useHobbyStore } from '../../store/hobbyStore';
import { useGoalStore } from '../../store/goalStore';
import { blankHobby, hobbyFromPreset, PRESET_KEYS, presetEmoji, presetName } from '../../data/hobbyPresets';
import { HEALTH_AREAS, HOBBY_STATUSES } from '../../utils/hobbies';
import { fromDraft, newBlockerRow, newExperienceRow, newSlotRow, toDraft, type HobbyDraft } from '../../utils/hobbyForm';
import { weekdayName } from '../../utils/hobbyText';
import { CostModal } from './CostModal';
import { CostRows } from './CostRows';
import { Choice, INPUT, LABEL, PRIMARY, SECONDARY } from './ui';
import type { ExperienceUnit, HealthArea, Hobby, HobbyCost, HobbySchool, Rating } from '../../types';
import { t } from '../../i18n';

const EMOJIS = ['⭐', '🏋️', '🏃', '🏄', '🪁', '⛵', '🚤', '🚴', '🏊', '🎾', '🥋', '🥊', '💃', '🤸', '🧘', '🥾', '🧗', '⚽', '🏐', '🏀', '🎸', '🎹', '📷', '🍳', '🎨', '📚', '♟️', '🎮', '🌱', '🎣'];
const COLORS = ['#f87171', '#fb923c', '#facc15', '#a3e635', '#4ade80', '#22d3ee', '#38bdf8', '#818cf8', '#a78bfa', '#e879f9', '#fb7185', '#94a3b8'];
const UNITS: ExperienceUnit[] = ['lesson', 'session', 'hour', 'month', 'year', 'course'];
const RATINGS = ([1, 2, 3, 4, 5] as const).map((n) => ({ value: n as Rating, label: String(n) }));
const SECTION = 'text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450';
const ADD_ROW = 'flex items-center gap-1 text-sm font-medium text-violet-700 dark:text-violet-300 hover:underline';

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('hobbies.form.remove')} className="p-2 rounded-lg text-slate-500 dark:text-slate-450 hover:text-rose-600 hover:dark:text-rose-400 flex-shrink-0">
      <X size={15} />
    </button>
  );
}

interface Props {
  hobby?: Hobby; // absent = add
  onClose: () => void;
}

export function HobbyFormModal({ hobby, onClose }: Props) {
  const addHobby = useHobbyStore((s) => s.addHobby);
  const updateHobby = useHobbyStore((s) => s.updateHobby);
  const goals = useGoalStore((s) => s.goals);
  const [d, setD] = useState<HobbyDraft>(() => toDraft(hobby ?? blankHobby('active')));
  const [nameError, setNameError] = useState(false);
  const [editingCost, setEditingCost] = useState<{ cost?: HobbyCost } | null>(null);
  const [more, setMore] = useState(Boolean(hobby && (hobby.level || hobby.target || hobby.notes)));

  const set = (change: Partial<HobbyDraft>) => setD((cur) => ({ ...cur, ...change }));
  type RowKey = 'experience' | 'blockers' | 'slots';
  const setRow = <K extends RowKey>(key: K, id: string, change: Partial<HobbyDraft[K][number]>) =>
    setD((cur) => ({ ...cur, [key]: cur[key].map((r) => (r.id === id ? { ...r, ...change } : r)) }));
  const removeRow = (key: RowKey, id: string) => setD((cur) => ({ ...cur, [key]: cur[key].filter((r) => r.id !== id) }));

  function setHealth(area: HealthArea, level: number) {
    const health = { ...d.health };
    if (level === 0) delete health[area];
    else health[area] = level as 1 | 2 | 3;
    set({ health });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const data = fromDraft(d);
    if (!data.name) {
      setNameError(true);
      return;
    }
    if (hobby) {
      // Costs are changed in the details; the ones this form opened with may be older than Finança's answer.
      const { costs: _costs, monthlyCost: _monthly, ...rest } = data;
      void [_costs, _monthly];
      updateHobby(hobby.id, rest);
    } else addHobby(data);
    onClose();
  }

  const rating = (key: 'wish' | 'effort' | 'cost') => (
    <div>
      <span className={LABEL}>{t(`hobbies.${key}`)}</span>
      <Choice label={t(`hobbies.${key}`)} value={d[key]} onChange={(v) => set({ [key]: v })} options={RATINGS} />
    </div>
  );

  return (
    <Modal
      title={hobby ? t('hobbies.form.editTitle') : t('hobbies.form.addTitle')}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={`${SECONDARY} flex-1 py-2.5`}>{t('common.cancel')}</button>
          <button type="submit" form="hobby-form" className={`${PRIMARY} flex-1 py-2.5`}>{t('common.save')}</button>
        </div>
      }
    >
      <form id="hobby-form" onSubmit={submit} className="space-y-6">
        <section className="space-y-4">
          <div>
            <label htmlFor="hobby-name" className={LABEL}>{t('hobbies.form.name')}</label>
            <input
              id="hobby-name"
              autoFocus
              value={d.name}
              aria-invalid={nameError}
              onChange={(e) => {
                set({ name: e.target.value });
                setNameError(false);
              }}
              placeholder={t('hobbies.form.namePh')}
              className={`${INPUT} ${nameError ? '!border-rose-500' : ''}`}
            />
            {!hobby && (
              <>
                <p className="text-xs text-slate-500 dark:text-slate-450 mt-2 mb-1.5">{t('hobbies.form.suggest')}</p>
                <div className="flex gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin">
                  {PRESET_KEYS.map((key) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => {
                        setD(toDraft(hobbyFromPreset(key, d.status)));
                        setNameError(false);
                      }}
                      className="shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-full text-xs border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-400"
                    >
                      {presetEmoji(key)} {presetName(key)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div>
            <span className={LABEL}>{t('hobbies.form.status')}</span>
            <Choice
              label={t('hobbies.form.status')}
              value={d.status}
              onChange={(status) => set({ status })}
              options={HOBBY_STATUSES.map((s) => ({ value: s, label: t(`hobbies.status.${s}`) }))}
              columns="grid-cols-2 sm:grid-cols-4"
            />
          </div>
          {(d.status === 'return' || d.status === 'try') && (
            <label className="block">
              <span className={LABEL}>{t('hobbies.form.startsOn')}</span>
              <input type="date" value={d.startsOn ?? ''} onChange={(e) => set({ startsOn: e.target.value })} className={INPUT} />
            </label>
          )}
          {rating('wish')}
        </section>

        <section className="space-y-4">
          <h3 className={SECTION}>{t('hobbies.form.takes')}</h3>
          <div>
            <label htmlFor="hobby-energy" className={`${LABEL} flex justify-between`}>
              {t('hobbies.energy')} <span className="tabular-nums">{d.energy}%</span>
            </label>
            <input id="hobby-energy" type="range" min={0} max={100} step={5} value={d.energy} onChange={(e) => set({ energy: Number(e.target.value) })} className="w-full accent-violet-600" />
            <p className="text-xs text-slate-500 dark:text-slate-450">{t('hobbies.energyHint')}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rating('effort')}
            {rating('cost')}
          </div>
          {!hobby && (
            <div className="space-y-2">
              <span className={LABEL}>{t('hobbies.costs')}</span>
              <CostRows costs={d.costs} onOpen={(cost) => setEditingCost({ cost })} />
              <button type="button" onClick={() => setEditingCost({})} className={ADD_ROW}>
                <Plus size={14} /> {t('hobbies.costForm.add')}
              </button>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <h3 className={SECTION}>{t('hobbies.form.gives')}</h3>
          <div className="space-y-2">
            <span className={LABEL}>{t('hobbies.form.health')}</span>
            {HEALTH_AREAS.map((area) => (
              <div key={area} className="sm:flex sm:items-center gap-3">
                <span className="block sm:w-44 flex-shrink-0 text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-1 sm:mb-0">{t(`hobbies.health.${area}`)}</span>
                <div className="flex-1">
                  <Choice
                    label={t(`hobbies.health.${area}`)}
                    value={d.health[area] ?? 0}
                    onChange={(v) => setHealth(area, v)}
                    options={([0, 1, 2, 3] as const).map((n) => ({ value: n as number, label: t(`hobbies.level.${n}`) }))}
                  />
                </div>
              </div>
            ))}
          </div>
          <div>
            <span className={LABEL}>{t('hobbies.form.together')}</span>
            <Choice
              label={t('hobbies.form.together')}
              value={d.together}
              onChange={(together) => set({ together })}
              options={(['no', 'could', 'yes'] as const).map((v) => ({ value: v, label: t(`hobbies.together.${v}`) }))}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className={SECTION}>{t('hobbies.form.schedule')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={d.slots.length > 0 ? 'opacity-50' : ''}>
              <label htmlFor="hobby-times" className={LABEL}>{t('hobbies.form.howOften')}</label>
              <div className="flex gap-1.5">
                <input id="hobby-times" type="number" inputMode="decimal" min="0" step="any" value={d.times} disabled={d.slots.length > 0} onChange={(e) => set({ times: e.target.value })} className={`${INPUT} !w-16`} />
                <select aria-label={t('hobbies.form.howOften')} value={d.per} disabled={d.slots.length > 0} onChange={(e) => set({ per: e.target.value as 'week' | 'month' })} className={`${INPUT} min-w-0 !px-1.5`}>
                  <option value="week">{t('hobbies.form.perWeek')}</option>
                  <option value="month">{t('hobbies.form.perMonth')}</option>
                </select>
              </div>
            </div>
            <label className="block">
              <span className={LABEL}>{t('hobbies.form.minutes')}</span>
              <input type="number" inputMode="numeric" min="0" step="1" value={d.minutes} onChange={(e) => set({ minutes: e.target.value })} className={INPUT} />
            </label>
          </div>
          <div className="space-y-2">
            <span className={LABEL}>{t('hobbies.form.slots')}</span>
            {d.slots.map((s) => (
              <div key={s.id} className="flex items-center gap-1.5">
                <select aria-label={t('hobbies.form.day')} value={s.day} onChange={(e) => setRow('slots', s.id, { day: Number(e.target.value) })} className={`${INPUT} min-w-0`}>
                  {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                    <option key={day} value={day}>{weekdayName(day, 'short')}</option>
                  ))}
                </select>
                <input type="time" aria-label={t('hobbies.form.time')} value={s.time} onChange={(e) => setRow('slots', s.id, { time: e.target.value })} className={`${INPUT} min-w-0`} />
                <input type="number" inputMode="numeric" min="0" step="1" aria-label={t('hobbies.form.minutes')} title={t('hobbies.form.minutes')} value={s.minutes} onChange={(e) => setRow('slots', s.id, { minutes: e.target.value })} className={`${INPUT} !w-20`} />
                <RemoveButton onClick={() => removeRow('slots', s.id)} />
              </div>
            ))}
            <button type="button" onClick={() => set({ slots: [...d.slots, newSlotRow(d.minutes)] })} className={ADD_ROW}>
              <Plus size={14} /> {t('hobbies.form.addSlot')}
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className={SECTION}>{t('hobbies.form.where')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['name', 'program', 'link', 'contact'] as const satisfies (keyof HobbySchool)[]).map((key) => (
              <label key={key} className="block">
                <span className={LABEL}>{t(`hobbies.school.${key}`)}</span>
                <input value={d.school[key]} onChange={(e) => set({ school: { ...d.school, [key]: e.target.value } })} placeholder={t(`hobbies.school.${key}Ph`)} className={INPUT} />
              </label>
            ))}
          </div>
          <label className="block">
            <span className={LABEL}>{t('hobbies.form.goal')}</span>
            <select value={d.linkedGoalId ?? ''} onChange={(e) => set({ linkedGoalId: e.target.value })} className={INPUT}>
              <option value="">{t('hobbies.form.noGoal')}</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>{g.icon ?? '🎯'} {g.title}</option>
              ))}
            </select>
          </label>
        </section>

        <section className="space-y-2">
          <h3 className={SECTION}>{t('hobbies.experience')}</h3>
          {d.experience.map((x) => (
            <div key={x.id} className="flex items-start gap-1.5">
              <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <input type="number" inputMode="decimal" min="0" step="any" aria-label={t('hobbies.experience.amount')} placeholder={t('hobbies.experience.amount')} value={x.amount} onChange={(e) => setRow('experience', x.id, { amount: e.target.value })} className={INPUT} />
                <select aria-label={t('hobbies.experience.unit')} value={x.unit} onChange={(e) => setRow('experience', x.id, { unit: e.target.value as ExperienceUnit })} className={INPUT}>
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{t(`hobbies.unit.${u}`)}</option>
                  ))}
                </select>
                <input aria-label={t('hobbies.experience.when')} placeholder={t('hobbies.experience.whenPh')} value={x.when} onChange={(e) => setRow('experience', x.id, { when: e.target.value })} className={INPUT} />
                <input aria-label={t('hobbies.experience.note')} placeholder={t('hobbies.experience.note')} value={x.note} onChange={(e) => setRow('experience', x.id, { note: e.target.value })} className={INPUT} />
              </div>
              <RemoveButton onClick={() => removeRow('experience', x.id)} />
            </div>
          ))}
          <button type="button" onClick={() => set({ experience: [...d.experience, newExperienceRow()] })} className={ADD_ROW}>
            <Plus size={14} /> {t('hobbies.experience.add')}
          </button>
        </section>

        <section className="space-y-2">
          <h3 className={SECTION}>{t('hobbies.blockers')}</h3>
          {d.blockers.map((b) => (
            <div key={b.id} className="flex items-center gap-1.5">
              <input aria-label={t('hobbies.blockers')} placeholder={t('hobbies.blockers.ph')} value={b.title} onChange={(e) => setRow('blockers', b.id, { title: e.target.value })} className={`${INPUT} min-w-0`} />
              <input type="number" inputMode="decimal" min="0" step="any" aria-label={t('hobbies.blockers.cost')} placeholder={t('hobbies.blockers.cost')} value={b.cost} onChange={(e) => setRow('blockers', b.id, { cost: e.target.value })} className={`${INPUT} !w-28`} />
              <RemoveButton onClick={() => removeRow('blockers', b.id)} />
            </div>
          ))}
          <button type="button" onClick={() => set({ blockers: [...d.blockers, newBlockerRow()] })} className={ADD_ROW}>
            <Plus size={14} /> {t('hobbies.blockers.add')}
          </button>
        </section>

        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-1 text-sm font-medium text-slate-600 dark:text-slate-300">
          <ChevronDown size={15} className={`transition-transform ${more ? 'rotate-180' : ''}`} /> {t('hobbies.form.more')}
        </button>
        {more && (
          <section className="space-y-4">
            <label className="block">
              <span className={LABEL}>{t('hobbies.form.level')}</span>
              <input value={d.level ?? ''} onChange={(e) => set({ level: e.target.value })} placeholder={t('hobbies.form.levelPh')} className={INPUT} />
            </label>
            <label className="block">
              <span className={LABEL}>{t('hobbies.form.target')}</span>
              <input value={d.target ?? ''} onChange={(e) => set({ target: e.target.value })} placeholder={t('hobbies.form.targetPh')} className={INPUT} />
            </label>
            <label className="block">
              <span className={LABEL}>{t('hobbies.form.notes')}</span>
              <textarea rows={3} value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} className={INPUT} />
            </label>
            <div>
              <span className={LABEL}>{t('hobbies.form.emoji')}</span>
              <div className="flex flex-wrap gap-1">
                {EMOJIS.map((e) => (
                  <button type="button" key={e} aria-pressed={d.emoji === e} onClick={() => set({ emoji: e })} className={`w-9 h-9 rounded-lg text-base ${d.emoji === e ? 'bg-violet-100 dark:bg-violet-400/20 ring-2 ring-violet-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className={LABEL}>{t('hobbies.form.color')}</span>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button type="button" key={c} aria-label={c} aria-pressed={d.color === c} onClick={() => set({ color: c })} className={`w-7 h-7 rounded-full ${d.color === c ? 'ring-2 ring-offset-2 ring-violet-500 dark:ring-offset-slate-900' : ''}`} style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
          </section>
        )}
      </form>
      {editingCost && (
        <CostModal
          hobby={fromDraft(d)}
          cost={editingCost.cost}
          onSave={(cost) => set({ costs: d.costs.some((c) => c.id === cost.id) ? d.costs.map((c) => (c.id === cost.id ? cost : c)) : [...d.costs, cost] })}
          onDelete={() => set({ costs: d.costs.filter((c) => c.id !== editingCost.cost!.id) })}
          onClose={() => setEditingCost(null)}
        />
      )}
    </Modal>
  );
}
