import { useState } from 'react';
import { Lock, Play } from 'lucide-react';
import { useHobbyStore } from '../../store/hobbyStore';
import { useToday } from '../../hooks/useToday';
import { openBlockers } from '../../utils/hobbies';
import { costPerMonth } from '../../utils/hobbyCosts';
import { defaultStart, isDue, stageOf, STAGES } from '../../utils/hobbyPlan';
import { money, shortDate } from '../../utils/hobbyText';
import { useMoveHobby } from './useMoveHobby';
import { CARD, Chip, INPUT } from './ui';
import type { Hobby, HobbyStage } from '../../types';
import { t } from '../../i18n';

const DRAG = 'application/x-orbit-hobby';

/** Every hobby by where it stands in the plan; drag one, or pick where it goes. */
export function PlanBoard({ onOpen }: { onOpen: (h: Hobby) => void }) {
  const { hobbies, updateHobby } = useHobbyStore();
  const move = useMoveHobby();
  const today = useToday();
  const [over, setOver] = useState<HobbyStage | null>(null);

  const moveTo = (h: Hobby, stage: HobbyStage) => move(h, stage, stage === 'planned' ? h.startsOn ?? defaultStart(today) : undefined);

  function card(h: Hobby) {
    const stage = stageOf(h);
    const blockers = openBlockers(h);
    const perMonth = costPerMonth(h, today);
    return (
      <li
        key={h.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG, h.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 border-l-4 p-2.5 space-y-2 lg:cursor-grab"
        style={{ borderLeftColor: h.color }}
      >
        <button onClick={() => onOpen(h)} className="block w-full text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:text-violet-700 hover:dark:text-violet-300">
          {h.emoji} {h.name}
        </button>
        <div className="flex flex-wrap gap-1 empty:hidden">
          {h.school?.name && <Chip>{h.school.name}</Chip>}
          {perMonth > 0 && <Chip>{t('hobbies.perMonthMoney', { amount: money(perMonth) })}</Chip>}
          {stage !== 'now' && stage !== 'past' && blockers.length > 0 && (
            <Chip tone="amber">
              <Lock size={11} /> {blockers.length === 1 ? blockers[0].title : t('hobbies.card.blockers', { count: blockers.length })}
            </Chip>
          )}
        </div>
        {stage === 'planned' && (
          <>
            <label className="block text-xs text-slate-500 dark:text-slate-450">
              {t('hobbies.plan.startsOn')}
              <input
                type="date"
                required
                value={h.startsOn}
                onChange={(e) => e.target.value && updateHobby(h.id, { startsOn: e.target.value })}
                className={`${INPUT} !py-1.5 !text-xs mt-0.5`}
              />
            </label>
            {isDue(h, today) && (
              <button onClick={() => moveTo(h, 'now')} className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium bg-violet-600 hover:bg-violet-700 text-white">
                <Play size={12} /> {t('hobbies.plan.startNow')}
              </button>
            )}
          </>
        )}
        <select
          value={stage}
          onChange={(e) => moveTo(h, e.target.value as HobbyStage)}
          aria-label={t('hobbies.plan.move', { name: h.name })}
          className={`${INPUT} !py-1.5 !px-2 !text-xs`}
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>{t(`hobbies.stage.${s}`)}</option>
          ))}
        </select>
      </li>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-300">{t('hobbies.plan.hint')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-start">
        {STAGES.map((stage) => {
          const list = hobbies
            .filter((h) => stageOf(h) === stage)
            .sort((a, b) => (stage === 'planned' ? a.startsOn!.localeCompare(b.startsOn!) : b.wish - a.wish || a.name.localeCompare(b.name)));
          return (
            <section
              key={stage}
              aria-label={t(`hobbies.stage.${stage}`)}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG)) return;
                e.preventDefault();
                setOver(stage);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const h = hobbies.find((x) => x.id === e.dataTransfer.getData(DRAG));
                if (h && stageOf(h) !== stage) moveTo(h, stage);
              }}
              className={`${CARD} p-3 lg:min-h-64 ${over === stage ? '!border-violet-400 dark:!border-violet-500 ring-2 ring-violet-400/40' : ''}`}
            >
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t(`hobbies.stage.${stage}`)} <span className="font-normal text-slate-500 dark:text-slate-450">{list.length}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-450 mb-2">
                {stage === 'planned' && list.length > 0 ? t('hobbies.plan.nextStart', { date: shortDate(list[0].startsOn!) }) : t(`hobbies.stage.${stage}.hint`)}
              </p>
              <ul className="space-y-2">{list.map(card)}</ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
