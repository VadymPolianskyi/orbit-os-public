import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import type { InstallmentPlan } from '../../types';
import { monthName, formatBRL } from '../../utils/formatters';
import { yearRange } from '../../utils/dateUtils';
import { t } from '../../i18n';

const PRESET_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#6b7280'];

interface Props {
  plan?: InstallmentPlan;
  onSave: (data: Omit<InstallmentPlan, 'id'>) => void;
  onClose: () => void;
}

export function InstallmentForm({ plan, onSave, onClose }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const { cards } = useCreditCardStore();
  const years = yearRange(2024, new Date().getFullYear() + 3);

  const [name, setName] = useState(plan?.name ?? '');
  const [categoryId, setCategoryId] = useState(plan?.categoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(plan?.subcategoryId ?? '');
  const [totalAmount, setTotalAmount] = useState(plan?.totalAmount ?? 0);
  const [numberOfMonths, setNumberOfMonths] = useState(plan?.numberOfMonths ?? 12);
  const [monthlyAmount, setMonthlyAmount] = useState(plan?.monthlyAmount ?? 0);
  const [startYear, setStartYear] = useState(plan?.startYear ?? new Date().getFullYear());
  const [startMonth, setStartMonth] = useState(plan?.startMonth ?? 1);
  const [color, setColor] = useState(plan?.color ?? PRESET_COLORS[0]);
  const [dueDayOfMonth, setDueDayOfMonth] = useState<string>(plan?.dueDayOfMonth?.toString() ?? '');
  const [comment, setComment] = useState(plan?.comment ?? '');
  const [creditCardId, setCreditCardId] = useState(plan?.creditCardId ?? '');
  const [manualMonthly, setManualMonthly] = useState(plan?.monthlyAmount !== undefined);

  const availableSubs = subcategories.filter((s) => s.categoryId === categoryId);
  const autoMonthly = numberOfMonths > 0 && totalAmount > 0 ? Math.round(totalAmount / numberOfMonths) : 0;
  const effectiveMonthly = manualMonthly ? monthlyAmount : autoMonthly;

  // End month calculation
  let endYear = startYear, endMonth = startMonth + numberOfMonths - 1;
  while (endMonth > 12) { endMonth -= 12; endYear++; }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || effectiveMonthly <= 0 || numberOfMonths <= 0) return;
    onSave({
      name: name.trim(),
      categoryId,
      subcategoryId: subcategoryId || undefined,
      totalAmount: totalAmount || effectiveMonthly * numberOfMonths,
      monthlyAmount: effectiveMonthly,
      numberOfMonths,
      startYear,
      startMonth,
      dueDayOfMonth: dueDayOfMonth ? parseInt(dueDayOfMonth) : undefined,
      color,
      comment: comment.trim() || undefined,
      creditCardId: creditCardId || undefined,
    });
    onClose();
  }

  return (
    <Modal title={plan ? t('binst.edit') : t('binst.new')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.name')}</label>
          <input
            type="text" value={name} onChange={(e) => setName(e.target.value)}
            placeholder={t('binst.namePh')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.category')}</label>
            <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.subcategory')}</label>
            <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900">
              <option value="">{t('binst.none')}</option>
              {availableSubs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.total')}</label>
            <AmountInput value={totalAmount} onChange={(v) => { setTotalAmount(v); if (!manualMonthly) setMonthlyAmount(0); }} className="w-full" placeholder="R$ 0,00" /* i18n-ignore: money format */ />
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('binst.totalHint')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.count')}</label>
            <input type="number" min={1} max={360} value={numberOfMonths}
              onChange={(e) => setNumberOfMonths(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.dueDay')}</label>
            <input
              type="number"
              min={1}
              max={31}
              value={dueDayOfMonth}
              onChange={(e) => setDueDayOfMonth(e.target.value)}
              placeholder={t('binst.dueDayPh')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">{t('binst.perInstallment')}</label>
            <button type="button" onClick={() => setManualMonthly(!manualMonthly)}
              className="text-xs text-blue-500 dark:text-blue-400 hover:underline">
              {manualMonthly ? t('binst.auto') : t('binst.manual')}
            </button>
          </div>
          {manualMonthly ? (
            <AmountInput value={monthlyAmount} onChange={setMonthlyAmount} className="w-full" />
          ) : (
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300">
              {autoMonthly > 0 ? formatBRL(autoMonthly) : '—'}
              {autoMonthly > 0 && totalAmount > 0 && (
                <span className="text-xs text-slate-400 dark:text-slate-500 ml-2">
                  {t('binst.division', { total: formatBRL(totalAmount), n: numberOfMonths })}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.start')}</label>
            <div className="flex gap-2">
              <select value={startMonth} onChange={(e) => setStartMonth(Number(e.target.value))}
                className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900">
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{monthName(i + 1)}</option>
                ))}
              </select>
              <select value={startYear} onChange={(e) => setStartYear(Number(e.target.value))}
                className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.end')}</label>
            <div className="border border-slate-100 dark:border-slate-800 rounded-lg px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300">
              {monthName(endMonth)} {endYear}
              <span className="text-xs text-slate-400 dark:text-slate-500 ml-1">{t('binst.months', { n: numberOfMonths })}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('binst.color')}</label>
          <div className="flex gap-2">
            {PRESET_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'hover:scale-105'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.comment')}</label>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder={t('binst.commentPh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" />
        </div>

        {cards.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('binst.chargedTo')}</label>
            <select
              value={creditCardId}
              onChange={(e) => setCreditCardId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('binst.direct')}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>💳 {c.name}{c.lastFour ? ` •••• ${c.lastFour}` : ''}</option>
              ))}
            </select>
            {creditCardId && <p className="text-xs text-violet-500 dark:text-violet-400 mt-1">{t('binst.inBill')}</p>}
          </div>
        )}

        {effectiveMonthly > 0 && numberOfMonths > 0 && (
          <div className="bg-blue-50 dark:bg-blue-400/10 rounded-xl px-4 py-3 text-sm">
            <div className="text-blue-700 dark:text-blue-400 font-medium">
              {t('binst.summary', { amount: formatBRL(effectiveMonthly), n: numberOfMonths, total: formatBRL(effectiveMonthly * numberOfMonths) })}
            </div>
            <div className="text-blue-500 dark:text-blue-400 text-xs mt-0.5">
              {monthName(startMonth)} {startYear} → {monthName(endMonth)} {endYear}
            </div>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!name.trim() || effectiveMonthly <= 0}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {plan ? t('common.save') : t('binst.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
