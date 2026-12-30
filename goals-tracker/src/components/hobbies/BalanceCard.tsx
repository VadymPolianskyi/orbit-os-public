import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useHobbyStore } from '../../store/hobbyStore';
import { brokenLimits, HEALTH_AREAS, mixOf, weeklyMinutes } from '../../utils/hobbies';
import { useToday } from '../../hooks/useToday';
import { money } from '../../utils/hobbyText';
import { formatMinutes } from '../../utils/timeStats';
import { LimitsModal } from './LimitsModal';
import { CARD } from './ui';
import type { Hobby } from '../../types';
import { t } from '../../i18n';

const striped = (color: string) => `repeating-linear-gradient(45deg, ${color} 0 5px, ${color}66 5px 10px)`;

function Figure({ label, value, limit, over }: { label: string; value: string; limit: string | null; over: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500 dark:text-slate-450">{label}</p>
      <p className={`text-lg font-semibold ${over ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'}`}>{value}</p>
      <p className="text-xs text-slate-500 dark:text-slate-450">{limit ? t('hobbies.balance.ofLimit', { limit }) : t('hobbies.balance.noLimit')}</p>
    </div>
  );
}

/**
 * How much of the person the current hobbies take (energy, hours, money) and what they give
 * (health areas). `trying` adds hobbies that aren't started yet, striped, to see if they fit.
 */
export function BalanceCard({ active, trying = [] }: { active: Hobby[]; trying?: Hobby[] }) {
  const limits = useHobbyStore((s) => s.limits);
  const [editingLimits, setEditingLimits] = useState(false);

  const today = useToday();
  const now = mixOf(active, today);
  const mix = mixOf([...active, ...trying], today);
  const over = brokenLimits(mix, limits);
  const scale = Math.max(100, mix.energy); // past 100% the bar rescales, and a line marks where 100% was
  const segments = [...active.map((hobby) => ({ hobby, isTrial: false })), ...trying.map((hobby) => ({ hobby, isTrial: true }))].filter(
    (s) => s.hobby.energy > 0
  );

  return (
    <section className={`${CARD} p-4 sm:p-5 space-y-5`} aria-label={t('hobbies.balance.title')}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('hobbies.balance.title')}</h2>
          {trying.length > 0 && (
            <p className="text-xs text-violet-700 dark:text-violet-300">{t('hobbies.balance.trying', { names: trying.map((h) => h.name).join(', ') })}</p>
          )}
        </div>
        <button
          onClick={() => setEditingLimits(true)}
          className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 hover:dark:text-violet-400 transition-colors"
        >
          <SlidersHorizontal size={13} /> {t('hobbies.balance.setLimits')}
        </button>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2 mb-1.5">
          <span className="text-sm text-slate-600 dark:text-slate-300">
            {t('hobbies.balance.energy')} <strong className="text-slate-800 dark:text-slate-100">{mix.energy}%</strong>
          </span>
          <span className={`text-xs font-medium ${mix.energy > 100 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {mix.energy > 100 ? t('hobbies.balance.over', { n: mix.energy - 100 }) : t('hobbies.balance.free', { n: 100 - mix.energy })}
          </span>
        </div>
        <div className="relative">
          <div className="flex gap-0.5 h-5 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800">
            {segments.map(({ hobby, isTrial }) => (
              <div
                key={hobby.id}
                title={`${hobby.name} · ${hobby.energy}%`}
                className="h-full transition-all duration-300"
                style={{ width: `${(hobby.energy / scale) * 100}%`, background: isTrial ? striped(hobby.color) : hobby.color }}
              />
            ))}
          </div>
          {mix.energy > 100 && (
            <div aria-hidden className="absolute -top-1 -bottom-1 w-0.5 bg-rose-600 dark:bg-rose-400" style={{ left: `${(100 / scale) * 100}%` }} />
          )}
        </div>
        {segments.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-450 mt-2">{t('hobbies.balance.none')}</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
            {segments.map(({ hobby, isTrial }) => (
              <li key={hobby.id} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <span aria-hidden className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: isTrial ? striped(hobby.color) : hobby.color }} />
                {hobby.name} {hobby.energy}% · {formatMinutes(weeklyMinutes(hobby))}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Figure
          label={t('hobbies.balance.time')}
          value={formatMinutes(mix.minutes)}
          limit={limits.weeklyHours === undefined ? null : formatMinutes(limits.weeklyHours * 60)}
          over={over.includes('time')}
        />
        <Figure
          label={t('hobbies.balance.money')}
          value={money(mix.monthlyCost)}
          limit={limits.monthlyBudget === undefined ? null : money(limits.monthlyBudget)}
          over={over.includes('money')}
        />
      </div>

      <div>
        <h3 className="text-sm text-slate-600 dark:text-slate-300 mb-2">{t('hobbies.balance.health')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
          {HEALTH_AREAS.map((area) => {
            const before = Math.round(now.health[area] * 100);
            const after = Math.round(mix.health[area] * 100);
            return (
              <div key={area}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 dark:text-slate-300">{t(`hobbies.health.${area}`)}</span>
                  <span className="text-slate-500 dark:text-slate-450 tabular-nums">{after > before ? `${before}% → ${after}%` : `${before}%`}</span>
                </div>
                <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <div className="h-full bg-violet-500 transition-all duration-300" style={{ width: `${before}%` }} />
                  <div className="h-full bg-violet-300 dark:bg-violet-300/60 transition-all duration-300" style={{ width: `${after - before}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-450 mt-3">{t('hobbies.balance.healthHint')}</p>
      </div>

      {editingLimits && <LimitsModal onClose={() => setEditingLimits(false)} />}
    </section>
  );
}
