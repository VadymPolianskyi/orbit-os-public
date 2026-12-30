import { CalendarClock, Check, Heart, Lock, MapPin } from 'lucide-react';
import { openBlockers, plannedPerMonth, practiceOf, startCost } from '../../utils/hobbies';
import { costPerMonth } from '../../utils/hobbyCosts';
import { stageOf } from '../../utils/hobbyPlan';
import { experienceText, money, rhythmText, shortDate } from '../../utils/hobbyText';
import { useHobbyStore } from '../../store/hobbyStore';
import { useToday } from '../../hooks/useToday';
import { Chip, HobbyIcon } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

interface Props {
  hobby: Hobby;
  onOpen: () => void;
  onDid: () => void;
}

export function HobbyCard({ hobby, onOpen, onDid }: Props) {
  const sessions = useHobbyStore((s) => s.sessions);
  const today = useToday();
  const active = hobby.status === 'active';
  const blockers = openBlockers(hobby);
  const practice = practiceOf(hobby.id, sessions, today);
  const toStart = startCost(hobby);
  const perMonth = costPerMonth(hobby, today);
  const experience = [experienceText(hobby), hobby.level].filter(Boolean).join(' · ');

  return (
    <div className="relative bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 hover:border-violet-300 hover:dark:border-violet-500/50 rounded-2xl p-4 transition-colors flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <HobbyIcon emoji={hobby.emoji} color={hobby.color} />
        <div className="min-w-0 flex-1">
          {/* The name's button covers the whole card, so anywhere on it opens the hobby. */}
          <button onClick={onOpen} className="text-left font-semibold text-sm text-slate-800 dark:text-slate-100 after:absolute after:inset-0 after:rounded-2xl">
            {hobby.name}
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-450">
            {active ? `${rhythmText(hobby)} · ${t('hobbies.card.energy', { n: hobby.energy })}` : experience || t('hobbies.card.energy', { n: hobby.energy })}
          </p>
        </div>
        {active && (
          <button
            onClick={onDid}
            aria-label={t('hobbies.card.didLabel', { name: hobby.name })}
            className="relative z-10 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-400 hover:text-violet-700 hover:dark:text-violet-300 transition-colors"
          >
            <Check size={13} /> {t('hobbies.card.did')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {active && <Chip tone="violet">{t('hobbies.card.thisMonth', { done: practice.thisMonth, planned: plannedPerMonth(hobby) })}</Chip>}
        {stageOf(hobby) === 'planned' && (
          <Chip tone="violet">
            <CalendarClock size={11} /> {t('hobbies.card.starts', { date: shortDate(hobby.startsOn!) })}
          </Chip>
        )}
        {active && experience && <Chip>{experience}</Chip>}
        {hobby.school?.name && (
          <Chip>
            <MapPin size={11} /> {hobby.school.name}
          </Chip>
        )}
        {perMonth > 0 && <Chip>{t('hobbies.perMonthMoney', { amount: money(perMonth) })}</Chip>}
        {hobby.target && <Chip>🎯 {hobby.target}</Chip>}
        {blockers.length > 0 && (
          <Chip tone="amber">
            <Lock size={11} /> {blockers.length === 1 ? blockers[0].title : t('hobbies.card.blockers', { count: blockers.length })}
          </Chip>
        )}
        {toStart > 0 && <Chip tone="amber">{t('hobbies.toStart', { amount: money(toStart) })}</Chip>}
        {hobby.together !== 'no' && (
          <Chip tone="rose">
            <Heart size={11} /> {t(`hobbies.together.${hobby.together}`)}
          </Chip>
        )}
      </div>
    </div>
  );
}
