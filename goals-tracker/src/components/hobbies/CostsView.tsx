import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useFinanceBillsStore } from '../../store/financeBillsStore';
import { useHobbyStore } from '../../store/hobbyStore';
import { useToday } from '../../hooks/useToday';
import { startCost } from '../../utils/hobbies';
import { costPerMonth, costPerSession, costsOf, forecast, monthOf, oneOffAhead } from '../../utils/hobbyCosts';
import { stageOf } from '../../utils/hobbyPlan';
import { money, monthName } from '../../utils/hobbyText';
import { CostModal } from './CostModal';
import { CostRows } from './CostRows';
import { CARD, HobbyIcon, SECONDARY } from './ui';
import type { Hobby, HobbyCost } from '../../types';
import { t } from '../../i18n';

const MONTHS = 12;

function Figure({ label, value, hint, over = false, wide = false }: { label: string; value: string; hint?: string; over?: boolean; wide?: boolean }) {
  return (
    <div className={`${CARD} p-4 min-w-0 ${wide ? 'col-span-2 sm:col-span-1' : ''}`}>
      <p className="text-xs text-slate-500 dark:text-slate-450">{label}</p>
      <p className={`text-xl font-semibold ${over ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'}`}>{value}</p>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-450">{hint}</p>}
    </div>
  );
}

/** What the hobbies cost: a month, the year ahead month by month, each time, and what is paid in Finança. */
export function CostsView({ onOpen }: { onOpen: (h: Hobby) => void }) {
  const { hobbies, limits, saveCost, removeCost } = useHobbyStore();
  const bills = useFinanceBillsStore((s) => s.bills);
  const today = useToday();
  const [withPlanned, setWithPlanned] = useState(true);
  const [month, setMonth] = useState(monthOf(today));
  const [editing, setEditing] = useState<{ hobby: Hobby; cost?: HobbyCost } | null>(null);

  const now = hobbies.filter((h) => stageOf(h) === 'now');
  const planned = hobbies.filter((h) => stageOf(h) === 'planned');
  const waiting = hobbies.filter((h) => stageOf(h) === 'next' || stageOf(h) === 'later');
  const counted = withPlanned ? [...now, ...planned] : now;

  const amounts = Object.fromEntries(bills.map((b) => [b.id, b.amounts]));
  const year = forecast(counted, monthOf(today), MONTHS, amounts);
  const max = Math.max(...year.map((m) => m.total), 1);
  const picked = year.find((m) => m.month === month) ?? year[0];
  const perMonth = counted.reduce((sum, h) => sum + costPerMonth(h, today), 0);
  const toStart = [...planned, ...waiting].reduce((sum, h) => sum + startCost(h) + oneOffAhead(h, today), 0);
  const budget = limits.monthlyBudget;

  return (
    <div className="space-y-4">
      {planned.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={withPlanned} onChange={() => setWithPlanned(!withPlanned)} className="w-4 h-4 accent-violet-600" />
          {t('hobbies.costs.withPlanned', { names: planned.map((h) => h.name).join(', ') })}
        </label>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Figure
          label={t('hobbies.costs.perMonth')}
          value={money(perMonth)}
          hint={budget === undefined ? undefined : t('hobbies.balance.ofLimit', { limit: money(budget) })}
          over={budget !== undefined && perMonth > budget}
        />
        <Figure label={t('hobbies.costs.nextYear')} value={money(year.reduce((sum, m) => sum + m.total, 0))} />
        <Figure wide label={t('hobbies.costs.toStart')} value={money(toStart)} hint={t('hobbies.costs.toStartHint')} />
      </div>

      <section className={`${CARD} p-4 sm:p-5`} aria-label={t('hobbies.costs.byMonth')}>
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-3">{t('hobbies.costs.byMonth')}</h2>
        <div className="flex gap-1 sm:gap-2">
          {year.map((m) => (
            <button
              key={m.month}
              onClick={() => setMonth(m.month)}
              aria-pressed={m.month === picked.month}
              aria-label={`${monthName(m.month, 'long')}: ${money(m.total)}`}
              className={`flex-1 min-w-0 rounded-lg pt-1 pb-1.5 ${m.month === picked.month ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              <span className="flex flex-col-reverse h-28 mx-0.5 sm:mx-1.5 rounded overflow-hidden">
                {m.parts.map(({ hobby, amount }) => (
                  <span key={hobby.id} style={{ height: `${(amount / max) * 100}%`, backgroundColor: hobby.color }} />
                ))}
              </span>
              <span className="block mt-1 text-[10px] sm:text-xs text-slate-500 dark:text-slate-450 truncate">{monthName(m.month).slice(0, 3)}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <strong className="text-slate-800 dark:text-slate-100">
            {monthName(picked.month, 'long')}: {money(picked.total)}
          </strong>
          {picked.parts.map(({ hobby, amount }) => (
            <span key={hobby.id} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: hobby.color }} /> {hobby.name} {money(amount)}
            </span>
          ))}
          {picked.parts.length === 0 && <span className="text-xs text-slate-500 dark:text-slate-450">{t('hobbies.costs.nothing')}</span>}
        </div>
      </section>

      {(['now', 'planned', 'waiting'] as const).map((group) => {
        const list = { now, planned, waiting }[group];
        if (list.length === 0) return null;
        return (
          <section key={group}>
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{t(`hobbies.costs.group.${group}`)}</h2>
            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
              {list.map((h) => {
                const monthly = costPerMonth(h, today);
                const each = costPerSession(h, today);
                return (
                  <li key={h.id} className={`${CARD} p-3 sm:p-4 space-y-3`}>
                    <div className="flex items-center gap-3">
                      <HobbyIcon emoji={h.emoji} color={h.color} size="sm" />
                      <button onClick={() => onOpen(h)} className="flex-1 min-w-0 text-left">
                        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{h.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-450">
                          {monthly > 0
                            ? [t('hobbies.perMonthMoney', { amount: money(monthly) }), t('hobbies.costs.aYear', { amount: money(monthly * 12) }), each !== null && t('hobbies.costs.each', { amount: money(each) })]
                                .filter(Boolean)
                                .join(' · ')
                            : t('hobbies.costs.none')}
                        </span>
                      </button>
                      <button onClick={() => setEditing({ hobby: h })} aria-label={t('hobbies.costs.addTo', { name: h.name })} className={`${SECONDARY} px-2.5 py-1.5 !text-xs`}>
                        <Plus size={13} /> {t('hobbies.costs.add')}
                      </button>
                    </div>
                    <CostRows costs={costsOf(h)} onOpen={(cost) => setEditing({ hobby: h, cost })} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {editing && (
        <CostModal
          hobby={editing.hobby}
          cost={editing.cost}
          onSave={(cost, dropBill) => saveCost(editing.hobby.id, cost, dropBill)}
          onDelete={(alsoBill) => removeCost(editing.hobby.id, editing.cost!.id, alsoBill)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
