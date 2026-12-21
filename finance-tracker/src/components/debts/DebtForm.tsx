import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { formatBRL, formatCurrency } from '../../utils/formatters';
import type { Debt } from '../../types';
import { t } from '../../i18n';

const CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP'] as const;

const PRESET_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#8b5cf6', '#ec4899', '#3b82f6', '#06b6d4', '#64748b'];

interface Props {
  debt?: Debt;
  onSave: (data: Omit<Debt, 'id'>) => void;
  onClose: () => void;
}

export function DebtForm({ debt, onSave, onClose }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const { plans } = useInstallmentStore();

  const [name, setName] = useState(debt?.name ?? '');
  const [color, setColor] = useState(debt?.color ?? PRESET_COLORS[0]);
  const [totalAmount, setTotalAmount] = useState(debt?.totalAmount ?? 0);
  const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>(debt?.currency ?? 'BRL');
  const [openingPaid, setOpeningPaid] = useState(debt?.openingPaid ?? 0);
  const [categoryId, setCategoryId] = useState(debt?.categoryId ?? '');
  const [subcategoryId, setSubcategoryId] = useState(debt?.subcategoryId ?? '');
  const [planIds, setPlanIds] = useState<string[]>(debt?.installmentPlanIds ?? []);
  const [comment, setComment] = useState(debt?.comment ?? '');

  const catSubs = subcategories.filter((s) => s.categoryId === categoryId);

  function togglePlan(id: string) {
    setPlanIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || totalAmount <= 0) return;
    onSave({
      name: name.trim(),
      color,
      currency: currency === 'BRL' ? undefined : currency,
      totalAmount,
      openingPaid: openingPaid > 0 ? openingPaid : undefined,
      categoryId: categoryId || undefined,
      subcategoryId: categoryId && subcategoryId ? subcategoryId : undefined,
      installmentPlanIds: planIds.length > 0 ? planIds : undefined,
      comment: comment.trim() || undefined,
    });
    onClose();
  }

  const field = 'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <Modal title={debt ? t('bdebt.edit') : t('bdebt.new')} onClose={onClose} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bdebt.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('bdebt.namePh')}
            autoFocus
            className={`${field} placeholder:text-slate-400 dark:placeholder:text-slate-500`}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bdebt.currency')}</label>
          <select value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)} className={field}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c === 'BRL' ? t('bdebt.brl') : c}</option>)}
          </select>
          {currency !== 'BRL' && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {t('bdebt.currencyHint', { currency })}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bdebt.totalAmount')}</label>
            <AmountInput value={totalAmount} onChange={setTotalAmount} className="w-full" currency={currency} placeholder={formatCurrency(0, currency)} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bdebt.paidBefore')}</label>
            <AmountInput value={openingPaid} onChange={setOpeningPaid} className="w-full" currency={currency} placeholder={formatCurrency(0, currency)} />
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {t('bdebt.paidBeforeHint')}
            </p>
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-3">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {t('bdebt.sources')}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 -mt-2">
            {t('bdebt.sourcesHint')}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{t('bdebt.category')}</label>
              <select
                value={categoryId}
                onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }}
                className={field}
              >
                <option value="">{t('bdebt.noneOpt')}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{t('bdebt.subcategory')}</label>
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                disabled={!categoryId || catSubs.length === 0}
                className={`${field} disabled:opacity-40`}
              >
                <option value="">{t('bdebt.allOfCat')}</option>
                {catSubs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          {plans.length > 0 && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{t('bdebt.installments')}</label>
              <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {plans.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={planIds.includes(p.id)}
                      onChange={() => togglePlan(p.id)}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="truncate">{p.name}</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-auto flex-shrink-0 tabular-nums">
                      {t('bdebt.perMonthAmt', { amount: formatBRL(p.monthlyAmount) })}
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                {t('bdebt.planHint')}
              </p>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bdebt.note')}</label>
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('bdebt.notePh')}
            className={`${field} placeholder:text-slate-400 dark:placeholder:text-slate-500`}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('bdebt.color')}</label>
          <div className="flex gap-2 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'hover:scale-105'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || totalAmount <= 0}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {debt ? t('common.save') : t('bdebt.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
