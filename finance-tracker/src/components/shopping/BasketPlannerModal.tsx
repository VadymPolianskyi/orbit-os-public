import { useMemo, useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { planBasket } from '../../selectors/shoppingSelectors';
import { formatBRL } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import type { ShoppingItem } from '../../types';
import { LABEL, PRIORITY_DOT, priorityLabel } from './shoppingUi';
import { t } from '../../i18n';

interface Props {
  items: ShoppingItem[];
  initialBudget?: number;
  onApply: (ids: string[], budget: number) => void;
  onClose: () => void;
}

/**
 * "Montar compra": type what you can spend, get a set of items spread across
 * categories (planBasket). Unticking an item re-flows the plan, so the freed
 * money goes to the next-best thing instead of sitting there.
 */
export function BasketPlannerModal({ items, initialBudget = 0, onApply, onClose }: Props) {
  const { getCategoryById } = useCategoryStore();
  const [budget, setBudget] = useState(initialBudget);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const today = getTodayISO();
  const plan = useMemo(() => planBasket(items, budget, today, excluded), [items, budget, today, excluded]);

  const byCategory = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const i of plan.picks) map.set(i.categoryId, [...(map.get(i.categoryId) ?? []), i]);
    return [...map.entries()];
  }, [plan.picks]);

  const toggle = (id: string) =>
    setExcluded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const usedPct = budget > 0 ? Math.min(100, (plan.total / budget) * 100) : 0;

  return (
    <Modal title={t('bshop.plan')} onClose={onClose} size="lg">
      <div className="space-y-5">
        <div>
          <label className={LABEL}>{t('bshop.howMuch')}</label>
          <AmountInput value={budget} onChange={setBudget} className="w-full" autoFocus />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t('bshop.plannerHint')}
          </p>
        </div>

        {budget > 0 && (
          <>
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {t('bshop.items', { count: plan.picks.length })} · {t('bshop.cats', { count: byCategory.length })}
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">
                  {formatBRL(plan.total)} <span className="text-slate-400 dark:text-slate-500">{t('bshop.ofBudget', { amount: formatBRL(budget) })}</span>
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${usedPct}%` }} />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t('bshop.leftover', { amount: formatBRL(plan.leftover) })}</div>
            </div>

            {plan.picks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('bshop.nothingFits')}</p>
            ) : (
              <div className="space-y-3">
                {byCategory.map(([catId, list]) => {
                  const cat = getCategoryById(catId);
                  return (
                    <div key={catId}>
                      <div className="text-xs font-semibold uppercase tracking-wide mb-1" style={{ color: cat?.color }}>
                        {cat?.icon ? `${cat.icon} ` : ''}{cat?.name ?? t('bshop.noCategory')}
                      </div>
                      <ul className="space-y-1">
                        {list.map((i) => (
                          <PlanRow key={i.id} item={i} checked onToggle={() => toggle(i.id)} />
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}

            {plan.rest.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
                  {t('bshop.outside', { n: plan.rest.length })}
                </summary>
                <ul className="mt-2 space-y-1">
                  {plan.rest.map((i) => (
                    <PlanRow
                      key={i.id}
                      item={i}
                      checked={false}
                      hint={excluded.has(i.id) ? t('bshop.removedByYou') : i.estimate > plan.leftover ? t('bshop.didntFit') : undefined}
                      onToggle={excluded.has(i.id) ? () => toggle(i.id) : undefined}
                    />
                  ))}
                </ul>
              </details>
            )}
          </>
        )}

        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={plan.picks.length === 0}
            onClick={() => { onApply(plan.picks.map((p) => p.id), budget); onClose(); }}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {t('bshop.useSelection')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function PlanRow({ item, checked, hint, onToggle }: { item: ShoppingItem; checked: boolean; hint?: string; onToggle?: () => void }) {
  return (
    <li className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${checked ? '' : 'opacity-60'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={!onToggle}
        onChange={onToggle}
        aria-label={checked ? t('bshop.takeOut', { name: item.name }) : t('bshop.putBack', { name: item.name })}
        className="w-4 h-4 accent-blue-600"
      />
      <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[item.priority]}`} title={priorityLabel(item.priority)} />
      <span className="flex-1 min-w-0 text-sm text-slate-700 dark:text-slate-200 truncate">{item.name}</span>
      {hint && <span className="text-[11px] text-slate-400 dark:text-slate-500">{hint}</span>}
      <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(item.estimate)}</span>
    </li>
  );
}
