import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Check, ExternalLink, Heart, Milestone, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useHobbyStore } from '../../store/hobbyStore';
import { useGoalStore } from '../../store/goalStore';
import { useNavStore } from '../../store/navStore';
import { toast } from '../../store/toastStore';
import { useRoadmapData } from '../../hooks/useRoadmapData';
import { useToday } from '../../hooks/useToday';
import { costPerSession, costsOf } from '../../utils/hobbyCosts';
import { webLink } from '../../utils/hobbyForm';
import { defaultStart, stageOf, STAGES } from '../../utils/hobbyPlan';
import { HEALTH_AREAS, plannedPerMonth, practiceOf, startCost, weeklyMinutes } from '../../utils/hobbies';
import { amountText, money, rhythmText, shortDate, weekdayName } from '../../utils/hobbyText';
import { formatMinutes } from '../../utils/timeStats';
import { CostModal } from './CostModal';
import { CostRows } from './CostRows';
import { SlotModal } from './SlotModal';
import { useMoveHobby } from './useMoveHobby';
import { Chip, Choice, INPUT, PRIMARY, SECONDARY } from './ui';
import type { Hobby, HobbyCost } from '../../types';
import { t } from '../../i18n';

const HEADING = 'text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-450 mb-2';
const RECENT = 5;

function Rating({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xs text-slate-500 dark:text-slate-450 mb-1">{label}</p>
      <div className="flex gap-1" role="img" aria-label={`${label}: ${t('hobbies.detail.rating', { n: value })}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= value ? 'bg-violet-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
        ))}
      </div>
    </div>
  );
}

interface Props {
  hobby: Hobby;
  onClose: () => void;
  onEdit: () => void;
  onDid: () => void;
}

/** Everything about one hobby, with what changes often (status, sessions, blockers) editable right here. */
export function HobbyDetailsModal({ hobby, onClose, onEdit, onDid }: Props) {
  const { sessions, saveCost, removeCost, addBlocker, toggleBlocker, deleteSession, deleteHobby, updateHobby } = useHobbyStore();
  const addGoal = useGoalStore((s) => s.addGoal);
  const goal = useRoadmapData().find((g) => g.id === hobby.linkedGoalId);
  const navigate = useNavigate();
  const today = useToday();
  const [newBlocker, setNewBlocker] = useState('');
  const move = useMoveHobby();
  const [editingCost, setEditingCost] = useState<{ cost?: HobbyCost } | null>(null);
  const [editingSlot, setEditingSlot] = useState<{ slotId?: string } | null>(null);
  const [askingBills, setAskingBills] = useState(false);
  const costs = costsOf(hobby);
  const each = costPerSession(hobby, today);
  const stage = stageOf(hobby);
  const link = webLink(hobby.school?.link);

  const practice = practiceOf(hobby.id, sessions, today);
  const recent = sessions.filter((s) => s.hobbyId === hobby.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  const helps = HEALTH_AREAS.filter((a) => hobby.health[a]);
  const toStart = startCost(hobby);

  function submitBlocker(e: React.FormEvent) {
    e.preventDefault();
    const title = newBlocker.trim();
    if (!title) return;
    addBlocker(hobby.id, title);
    setNewBlocker('');
  }

  function makeGoal() {
    const linkedGoalId = addGoal({ title: hobby.target ? `${hobby.name}: ${hobby.target}` : hobby.name, icon: hobby.emoji, color: hobby.color });
    updateHobby(hobby.id, { linkedGoalId });
    toast(t('hobbies.detail.goalMade', { name: hobby.name }), { tone: 'success' });
  }

  function openGoal(id: string) {
    const nav = useNavStore.getState();
    nav.setView('map');
    nav.setFocusId(id);
    onClose();
    navigate('/');
  }

  function remove(alsoBills?: boolean) {
    if (alsoBills === undefined && costs.some((c) => c.bill?.own)) {
      setAskingBills(true);
      return;
    }
    const undo = deleteHobby(hobby.id, alsoBills);
    onClose();
    toast(t('hobbies.deleted', { name: hobby.name }), { action: { label: t('shared.undo'), onClick: undo } });
  }

  return (
    <Modal
      title={`${hobby.emoji} ${hobby.name}`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={() => remove()} aria-label={t('common.delete')} title={t('common.delete')} className={`${SECONDARY} px-3 py-2.5 hover:text-rose-600 hover:dark:text-rose-400`}>
            <Trash2 size={15} />
          </button>
          <button onClick={onEdit} className={`${SECONDARY} flex-1 py-2.5`}>
            <Pencil size={14} /> {t('common.edit')}
          </button>
          <button onClick={onDid} className={`${PRIMARY} flex-1 py-2.5`}>
            <Check size={15} /> {t('hobbies.card.did')}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {askingBills && (
          <div role="alert" className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-400/10 p-3 space-y-2">
            <p className="text-sm text-amber-900 dark:text-amber-200">{t('hobbies.detail.askBills')}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => remove(true)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.deleteBoth')}</button>
              <button onClick={() => remove(false)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.deleteHere')}</button>
            </div>
          </div>
        )}
        <div>
          <h3 className={HEADING}>{t('hobbies.detail.moveTo')}</h3>
          <Choice
            label={t('hobbies.detail.moveTo')}
            value={stage}
            onChange={(next) => move(hobby, next, next === 'planned' ? defaultStart(today) : undefined)}
            options={STAGES.map((s) => ({ value: s, label: t(`hobbies.stage.${s}`) }))}
            columns="grid-cols-2 sm:grid-cols-5"
          />
          {stage === 'planned' && (
            <label className="flex items-center gap-3 mt-2 text-sm text-slate-600 dark:text-slate-300">
              {t('hobbies.plan.startsOn')}
              <input type="date" required value={hobby.startsOn} onChange={(e) => e.target.value && updateHobby(hobby.id, { startsOn: e.target.value })} className={`${INPUT} !w-auto`} />
            </label>
          )}
        </div>

        {(hobby.target || hobby.level || hobby.together !== 'no') && (
          <div className="flex flex-wrap gap-1.5">
            {hobby.target && <Chip tone="violet">🎯 {hobby.target}</Chip>}
            {hobby.level && <Chip>{hobby.level}</Chip>}
            {hobby.together !== 'no' && (
              <Chip tone="rose">
                <Heart size={11} /> {t(`hobbies.together.${hobby.together}`)}
              </Chip>
            )}
          </div>
        )}

        <div>
          <h3 className={HEADING}>{t('hobbies.detail.glance')}</h3>
          <div className="grid grid-cols-3 gap-4 mb-3">
            <Rating label={t('hobbies.wish')} value={hobby.wish} />
            <Rating label={t('hobbies.effort')} value={hobby.effort} />
            <Rating label={t('hobbies.cost')} value={hobby.cost} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip>{t('hobbies.card.energy', { n: hobby.energy })}</Chip>
            <Chip>
              {rhythmText(hobby)} · {formatMinutes(weeklyMinutes(hobby))}
            </Chip>
            {each !== null && <Chip>{t('hobbies.costs.each', { amount: money(each) })}</Chip>}
          </div>
        </div>

        <div>
          <h3 className={HEADING}>{t('hobbies.form.schedule')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {hobby.slots.map((s) => (
              <button key={s.id} onClick={() => setEditingSlot({ slotId: s.id })} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>
                {[weekdayName(s.day, 'short'), s.time, formatMinutes(s.minutes)].filter(Boolean).join(' · ')}
              </button>
            ))}
            <button onClick={() => setEditingSlot({})} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>
              <CalendarPlus size={13} /> {t('hobbies.week.setDays')}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className={`${HEADING} !mb-0`}>{t('hobbies.costs')}</h3>
          <CostRows costs={costs} onOpen={(cost) => setEditingCost({ cost })} />
          <button onClick={() => setEditingCost({})} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>
            <Plus size={13} /> {t('hobbies.costForm.add')}
          </button>
        </div>

        {hobby.school && (
          <div>
            <h3 className={HEADING}>{t('hobbies.form.where')}</h3>
            <p className="text-sm text-slate-700 dark:text-slate-200">{[hobby.school.name, hobby.school.program, hobby.school.contact].filter(Boolean).join(' · ')}</p>
            {link ? (
              <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-violet-700 dark:text-violet-300 hover:underline break-all">
                <ExternalLink size={13} /> {hobby.school.link}
              </a>
            ) : (
              hobby.school.link && <p className="text-sm text-slate-600 dark:text-slate-300 break-all">{hobby.school.link}</p>
            )}
          </div>
        )}

        {helps.length > 0 && (
          <div>
            <h3 className={HEADING}>{t('hobbies.form.gives')}</h3>
            <div className="flex flex-wrap gap-1.5">
              {helps.map((a) => (
                <Chip key={a} tone="green">
                  {t(`hobbies.health.${a}`)}: {t(`hobbies.level.${hobby.health[a]!}`).toLowerCase()}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div>
          <h3 className={HEADING}>
            {t('hobbies.blockers')} {toStart > 0 && <span className="normal-case font-normal">· {t('hobbies.toStart', { amount: money(toStart) })}</span>}
          </h3>
          <ul className="space-y-1">
            {hobby.blockers.map((b) => (
              <li key={b.id}>
                <label className="flex items-center gap-2.5 py-1 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={b.done} onChange={() => toggleBlocker(hobby.id, b.id)} className="w-4 h-4 accent-violet-600" />
                  <span className={`flex-1 min-w-0 ${b.done ? 'line-through text-slate-500 dark:text-slate-450' : ''}`}>{b.title}</span>
                  {b.cost !== undefined && <span className="text-xs text-slate-500 dark:text-slate-450">{money(b.cost)}</span>}
                </label>
              </li>
            ))}
          </ul>
          <form onSubmit={submitBlocker} className="flex gap-2 mt-1">
            <input value={newBlocker} onChange={(e) => setNewBlocker(e.target.value)} placeholder={t('hobbies.blockers.ph')} aria-label={t('hobbies.blockers.add')} className={INPUT} />
            <button type="submit" disabled={!newBlocker.trim()} aria-label={t('hobbies.blockers.add')} className={`${SECONDARY} px-3 disabled:opacity-40`}>
              <Plus size={15} />
            </button>
          </form>
        </div>

        {hobby.experience.length > 0 && (
          <div>
            <h3 className={HEADING}>{t('hobbies.experience')}</h3>
            <ul className="space-y-1">
              {hobby.experience.map((e) => (
                <li key={e.id} className="text-sm text-slate-700 dark:text-slate-200">
                  <span className="font-medium">{amountText(e)}</span>
                  <span className="text-slate-500 dark:text-slate-450">{[e.when, e.note].filter(Boolean).map((x) => ` · ${x}`)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h3 className={HEADING}>{t('hobbies.detail.practice')}</h3>
          {practice.total === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-450">{t('hobbies.detail.noSessions')}</p>
          ) : (
            <>
              <p className="text-sm text-slate-700 dark:text-slate-200 mb-1.5">
                {hobby.status === 'active' && `${t('hobbies.card.thisMonth', { done: practice.thisMonth, planned: plannedPerMonth(hobby) })} · `}
                {t('hobbies.detail.sessionsLogged', { count: practice.total })} · {t('hobbies.detail.last', { date: shortDate(practice.last!) })}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {recent.map((s) => (
                  <li key={s.id} className="inline-flex items-center gap-1 text-xs pl-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {shortDate(s.date)}
                    <button onClick={() => deleteSession(s.id)} aria-label={t('hobbies.detail.removeSession', { date: shortDate(s.date) })} className="p-1 rounded-full hover:text-rose-600 hover:dark:text-rose-400">
                      <X size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div>
          <h3 className={HEADING}>{t('hobbies.detail.goal')}</h3>
          {goal ? (
            <button onClick={() => openGoal(goal.id)} className="flex items-center gap-2 text-sm text-violet-700 dark:text-violet-300 hover:underline">
              <Milestone size={14} /> {goal.title} · {t('hobbies.detail.goalProgress', { n: Math.round(goal.progress) })}
            </button>
          ) : (
            <button onClick={makeGoal} className={`${SECONDARY} px-3 py-2`}>
              <Milestone size={14} /> {t('hobbies.detail.makeGoal')}
            </button>
          )}
        </div>

        {hobby.notes && <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{hobby.notes}</p>}
      </div>
      {editingCost && (
        <CostModal
          hobby={hobby}
          cost={editingCost.cost}
          onSave={(cost, dropBill) => saveCost(hobby.id, cost, dropBill)}
          onDelete={(alsoBill) => removeCost(hobby.id, editingCost.cost!.id, alsoBill)}
          onClose={() => setEditingCost(null)}
        />
      )}
      {editingSlot && <SlotModal hobbies={[hobby]} hobbyId={hobby.id} {...editingSlot} onClose={() => setEditingSlot(null)} />}
    </Modal>
  );
}
