import { useState } from 'react';
import { Heart, Lock, Play } from 'lucide-react';
import { useHobbyStore } from '../../store/hobbyStore';
import { toast } from '../../store/toastStore';
import { brokenLimits, mixOf, openBlockers, PRIORITY_FACTORS, rankHobbies, startCost } from '../../utils/hobbies';
import { money } from '../../utils/hobbyText';
import { BalanceCard } from './BalanceCard';
import { CARD, Chip, Choice, HobbyIcon, SECONDARY } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

/** The hobbies waiting their turn, best first, next to what taking them up would do to the balance. */
export function WhatNext({ onOpen }: { onOpen: (h: Hobby) => void }) {
  const { hobbies, weights, limits, setWeight, setStatus } = useHobbyStore();
  const [tryingIds, setTryingIds] = useState<string[]>([]);

  const active = hobbies.filter((h) => h.status === 'active');
  const ranked = rankHobbies(hobbies, weights);
  const trying = ranked.map((r) => r.hobby).filter((h) => tryingIds.includes(h.id));

  const toggle = (id: string) => setTryingIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  function start(h: Hobby) {
    const before = h.status;
    setStatus(h.id, 'active');
    toast(t('hobbies.next.started', { name: h.name }), { tone: 'success', action: { label: t('shared.undo'), onClick: () => setStatus(h.id, before) } });
  }

  if (ranked.length === 0) {
    return <p className={`${CARD} p-6 text-sm text-center text-slate-600 dark:text-slate-300`}>{t('hobbies.next.empty')}</p>;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
      <div className="lg:col-span-3 space-y-3 min-w-0">
        <div>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">{t('hobbies.next.title')}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('hobbies.next.subtitle')}</p>
        </div>
        <ol className="space-y-2">
          {ranked.map(({ hobby, score, fills }, i) => {
            const isTrying = tryingIds.includes(hobby.id);
            const over = brokenLimits(mixOf([...active, ...trying.filter((h) => h.id !== hobby.id), hobby]), limits);
            const blockers = openBlockers(hobby);
            const toStart = startCost(hobby);
            return (
              <li key={hobby.id} className={`${CARD} p-3 sm:p-4 ${isTrying ? '!border-violet-400 dark:!border-violet-500' : ''}`}>
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={isTrying}
                    onChange={() => toggle(hobby.id)}
                    aria-label={t('hobbies.next.tryIt', { name: hobby.name })}
                    className="w-5 h-5 accent-violet-600 flex-shrink-0"
                  />
                  <HobbyIcon emoji={hobby.emoji} color={hobby.color} size="sm" />
                  <button onClick={() => onOpen(hobby)} className="flex-1 min-w-0 text-left">
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {i + 1}. {hobby.name}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-450">
                      {t(`hobbies.status.${hobby.status}`)} · {t('hobbies.card.energy', { n: hobby.energy })}
                    </span>
                  </button>
                  <span role="img" aria-label={t('hobbies.next.score', { n: score })} title={t('hobbies.next.score', { n: score })} className="text-lg font-bold tabular-nums text-violet-700 dark:text-violet-300">
                    {score}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2.5 sm:pl-8">
                  {fills.length > 0 && <Chip tone="green">{t('hobbies.next.fills', { areas: fills.map((a) => t(`hobbies.health.${a}`).toLowerCase()).join(', ') })}</Chip>}
                  {hobby.together !== 'no' && (
                    <Chip tone="rose">
                      <Heart size={11} /> {t(`hobbies.together.${hobby.together}`)}
                    </Chip>
                  )}
                  {blockers.length > 0 && (
                    <Chip tone="amber">
                      <Lock size={11} /> {blockers.map((b) => b.title).join(', ')}
                      {toStart > 0 && ` · ${money(toStart)}`}
                    </Chip>
                  )}
                  {over.length > 0 ? (
                    <Chip tone="rose">{t('hobbies.next.tooMuch', { reasons: over.map((o) => t(`hobbies.next.over.${o}`)).join(', ') })}</Chip>
                  ) : (
                    <Chip>{t('hobbies.next.fits')}</Chip>
                  )}
                  <button onClick={() => start(hobby)} className={`${SECONDARY} ml-auto px-2.5 py-1.5 !text-xs`}>
                    <Play size={12} /> {t('hobbies.next.start')}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="lg:col-span-2 space-y-4 lg:sticky lg:top-6 min-w-0">
        <BalanceCard active={active} trying={trying} />
        <section className={`${CARD} p-4 sm:p-5 space-y-3`}>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('hobbies.next.weights')}</h2>
          {PRIORITY_FACTORS.map((f) => (
            <div key={f}>
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-1">{t(`hobbies.next.factor.${f}`)}</p>
              <Choice
                label={t(`hobbies.next.factor.${f}`)}
                value={weights[f]}
                onChange={(v) => setWeight(f, v)}
                options={([0, 1, 2, 3] as const).map((n) => ({ value: n as number, label: t(`hobbies.next.weight.${n}`) }))}
              />
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
