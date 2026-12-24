import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { limitFor, nextLimitChange, ymKey, type CategoryPlan } from '../../selectors/categoryPlan';
import type { YearMonth } from '../../selectors/categorySpend';
import { formatBRL, formatMonthKey, monthNameFull } from '../../utils/formatters';
import { INPUT } from './planUi';
import { t } from '../../i18n';

interface Props {
  month: YearMonth;
  plan: CategoryPlan;
  /** What to plan; without it the form asks. */
  target?: { categoryId: string; subcategoryId?: string };
  onClose: () => void;
}

export function LimitForm({ month, plan, target, onClose }: Props) {
  const { categories, subcategories, categoryLimits, setCategoryLimit } = useCategoryStore();
  const key = ymKey(month);
  const [categoryId, setCategoryId] = useState(target?.categoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(target?.subcategoryId ?? '');
  const rowOf = (c: string, s: string) => {
    const row = limitFor(categoryLimits, c, s || undefined, key);
    return row?.amount === null ? undefined : row;
  };
  const current = rowOf(categoryId, subcategoryId);
  const [amount, setAmount] = useState(current?.amount ?? 0);
  const [onlyMonth, setOnlyMonth] = useState(!!current?.onlyMonth);
  const [note, setNote] = useState(current?.note ?? '');

  function pick(c: string, s: string) {
    const row = rowOf(c, s);
    setCategoryId(c);
    setSubcategoryId(s);
    setAmount(row?.amount ?? 0);
    setOnlyMonth(!!row?.onlyMonth);
    setNote(row?.note ?? '');
  }

  const cat = categories.find((c) => c.id === categoryId);
  const subs = subcategories.filter((s) => s.categoryId === categoryId);
  const sub = subs.find((s) => s.id === subcategoryId);
  const planRow = plan.rows.find((r) => r.categoryId === categoryId);
  const average = (sub ? planRow?.subs.find((s) => s.subcategoryId === sub.id) : planRow)?.average ?? 0;
  const next = nextLimitChange(categoryLimits, categoryId, subcategoryId || undefined, key);
  const monthLabel = `${monthNameFull(month.month)}/${month.year}`;

  function save(value: number | null) {
    setCategoryLimit({ categoryId, subcategoryId: subcategoryId || undefined, month: key, amount: value, onlyMonth, note });
    onClose();
  }

  const label = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';
  return (
    <Modal title={target ? t('limits.formTitle', { name: sub?.name ?? cat?.name ?? '' }) : t('limits.new')} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (categoryId && amount > 0) save(amount); }} className="space-y-4">
        {!target && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="limit-category" className={label}>{t('limits.category')}</label>
              <select id="limit-category" className={INPUT} value={categoryId} onChange={(e) => pick(e.target.value, '')}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="limit-subcategory" className={label}>{t('limits.subcategory')}</label>
              <select id="limit-subcategory" className={INPUT} value={subcategoryId} onChange={(e) => pick(categoryId, e.target.value)}>
                <option value="">{t('limits.whole')}</option>
                {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
        )}

        <div>
          <div className={label}>{t('limits.amount')}</div>
          <AmountInput value={amount} onChange={setAmount} className="w-full" autoFocus={!!target} aria-label={t('limits.amount')} />
          {average > 0 && average !== amount && (
            <button type="button" onClick={() => setAmount(average)} className="mt-1 text-xs text-blue-600 dark:text-blue-400 hover:underline">
              {t('limits.useAverage', { amount: formatBRL(average) })}
            </button>
          )}
        </div>

        <fieldset>
          <legend className={label}>{t('limits.scope')}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700 dark:text-slate-200">
            {[false, true].map((only) => (
              <label key={String(only)} className="inline-flex items-center gap-2 cursor-pointer">
                <input type="radio" name="limit-scope" checked={onlyMonth === only} onChange={() => setOnlyMonth(only)} className="accent-blue-600" />
                {t(only ? 'limits.scopeOnly' : 'limits.scopeFrom', { month: monthLabel })}
              </label>
            ))}
          </div>
          {!onlyMonth && next && (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {next.amount === null
                ? t('limits.ends', { month: formatMonthKey(next.from) })
                : t('limits.changesTo', { amount: formatBRL(next.amount), month: formatMonthKey(next.from) })}
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor="limit-note" className={label}>{t('limits.note')}</label>
          <textarea id="limit-note" rows={2} className={`${INPUT} resize-none`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('limits.notePh')} />
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {current && (
            <button type="button" onClick={() => save(null)} className="inline-flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400 rounded-xl px-3 py-2.5 hover:bg-red-50 hover:dark:bg-red-400/10 transition-colors">
              <Trash2 size={14} /> {t('limits.remove')}
            </button>
          )}
          <button type="button" onClick={onClose} className="ml-auto border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!categoryId || amount <= 0} className="bg-blue-600 text-white rounded-xl px-5 py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
