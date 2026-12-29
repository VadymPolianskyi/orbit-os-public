import { ForeignEntryForm } from '../wallet/ForeignMoveForm';
import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { WalletMoveForm } from '../wallet/WalletMoveForm';
import { RefundModal } from '../refund/RefundModal';
import { canRefund, refundedAmount } from '../../selectors/refundSelectors';
import { useFinancialStore } from '../../store/financialStore';
import { LessonsModal } from '../lessons/LessonsModal';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useTemplateStore } from '../../store/templateStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import type { MonthlyEntry } from '../../types';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import { t } from '../../i18n';
import { WhoSpentPicker } from '../shared/WhoSpentPicker';
import { currentPersonId } from '../../sync/people';
import { LimitHint } from '../plan/LimitHint';
import { PaidFromFields } from './PaidFromFields';
import { caixinhaPaidFor, caixinhaSplitValid } from './paidFrom';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { foreignWalletIdOf, isWalletReturn } from '../../selectors/walletSelectors';

interface Props {
  year: number;
  month: number;
  entry?: MonthlyEntry;
  // Prefills a brand-new entry (name/category/amount) without treating it as
  // editing `entry` — used e.g. to promote an ad-hoc expense into next
  // month's plan while still letting the user correct the amount first.
  // Ignored when `entry` is set.
  initial?: Partial<Pick<MonthlyEntry, 'name' | 'categoryId' | 'subcategoryId' | 'plannedAmount' | 'comment'>>;
  onSave: (data: Omit<MonthlyEntry, 'id'>) => void;
  onClose: () => void;
}

export function EntryForm({ year, month, entry, initial, onSave, onClose }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const { templates, updateTemplate } = useTemplateStore();
  const { cards } = useCreditCardStore();
  const entries = useFinancialStore((s) => s.entries);
  const [refunding, setRefunding] = useState(false);
  const refunded = entry ? refundedAmount(entry.id, entries) : 0;
  const [name, setName] = useState(entry?.name ?? initial?.name ?? '');
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? initial?.categoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(entry?.subcategoryId ?? initial?.subcategoryId ?? '');
  const [plannedAmount, setPlannedAmount] = useState(entry?.plannedAmount ?? initial?.plannedAmount ?? 0);
  const [actualAmount, setActualAmount] = useState(entry?.actualAmount ?? entry?.plannedAmount ?? 0);
  const [dueDayOfMonth, setDueDayOfMonth] = useState<string>(entry?.dueDayOfMonth?.toString() ?? '');
  const [comment, setComment] = useState(entry?.comment ?? initial?.comment ?? '');
  const [creditCardId, setCreditCardId] = useState(entry?.creditCardId ?? '');
  const [paidDate, setPaidDate] = useState(entry?.paidDate ?? '');
  const [paidTime, setPaidTime] = useState(entry?.paidTime ?? '');
  const [addedBy, setAddedBy] = useState<string | undefined>(entry ? entry.addedBy : currentPersonId() ?? undefined);

  const lessonTemplate = entry?.templateId ? templates.find((tpl) => tpl.id === entry.templateId && tpl.lessons) : undefined;
  const [lessonsOpen, setLessonsOpen] = useState(false);
  // A paid planned lançamento: where the money came from can be fixed afterwards.
  const editsSource = !!entry?.isPaid && !entry.isQuickExpense && !entry.linkedCreditCardId;
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const [wallet, setWallet] = useState(entry?.paidFromWallet ?? '');
  const [fromCaixinha, setFromCaixinha] = useState<Record<string, number>>(() => (entry ? caixinhaPaidFor(entry.id, useCaixinhaStore.getState().caixinhas) : {}));

  const availableSubs = subcategories.filter((s) => s.categoryId === categoryId);

  // What already came back caps how low the lançamento can go.
  const belowRefunded = refunded > (entry?.isPaid ? actualAmount : plannedAmount);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || plannedAmount <= 0 || belowRefunded) return;

    // If this entry came from a recurring template and the amount changed,
    // write the new amount back to the template as an override for this exact
    // year+month only — it must not affect this month in other years.
    if (entry?.templateId && plannedAmount !== entry.plannedAmount) {
      const template = templates.find((tpl) => tpl.id === entry.templateId);
      if (template) {
        const existingOverrides = template.monthlyAmounts ?? {};
        const yearOverrides = existingOverrides[year] ?? {};
        const newYearOverrides = plannedAmount === template.plannedAmount
          // amount matches the default — remove the override to keep template clean
          ? Object.fromEntries(Object.entries(yearOverrides).filter(([k]) => Number(k) !== month))
          // different from default — set the per-month override for this year only
          : { ...yearOverrides, [month]: plannedAmount };

        const newOverrides = { ...existingOverrides };
        if (Object.keys(newYearOverrides).length > 0) newOverrides[year] = newYearOverrides;
        else delete newOverrides[year];

        updateTemplate(entry.templateId, {
          monthlyAmounts: Object.keys(newOverrides).length > 0 ? newOverrides : undefined,
        });
        // syncTemplateEntries (called inside updateTemplate) will update all matching
        // entries including this one with the correct amount, so we call onSave to
        // persist the other field changes (comment, due day, etc.) as well.
      }
    }

    onSave({
      year,
      month,
      name: name.trim(),
      categoryId,
      subcategoryId: subcategoryId || undefined,
      plannedAmount,
      isPaid: entry?.isPaid ?? false,
      paidDate: entry?.isPaid ? paidDate || entry.paidDate : entry?.paidDate,
      paidTime: entry?.isPaid ? paidTime || undefined : entry?.paidTime,
      actualAmount: entry?.isPaid ? actualAmount : entry?.actualAmount,
      dueDayOfMonth: dueDayOfMonth ? parseInt(dueDayOfMonth) : undefined,
      comment: comment.trim() || undefined,
      templateId: entry?.templateId,
      installmentPlanId: entry?.installmentPlanId,
      creditCardId: creditCardId || undefined,
      linkedCreditCardId: entry?.linkedCreditCardId,
      addedBy,
      ...(editsSource ? { paidFromWallet: !creditCardId && wallet ? wallet : undefined } : {}),
    });
    if (editsSource && entry) {
      const before = caixinhaPaidFor(entry.id, useCaixinhaStore.getState().caixinhas);
      const useCaixinhas = !wallet && !creditCardId;
      for (const id of new Set([...Object.keys(before), ...Object.keys(fromCaixinha)])) {
        const next = useCaixinhas ? (fromCaixinha[id] ?? 0) : 0;
        if (next !== (before[id] ?? 0)) {
          useCaixinhaStore.getState().setEntryPayment(id, entry.id, next, (paidDate || entry.paidDate || getTodayISO()).slice(0, 10), name.trim());
        }
      }
    }
    onClose();
  }

  if (entry?.isPaid && foreignWalletIdOf(entry)) return <ForeignEntryForm entry={entry} onClose={onClose} />;
  if (entry && isWalletReturn(entry)) return <WalletMoveForm person={entry.walletTransferTo!} back entry={entry} onClose={onClose} />;
  if (entry && (entry.refundOf || refunding)) return <RefundModal entry={entry} onClose={onClose} />;

  return (
    <Modal title={entry ? t('budgetA.form.editTitle') : t('budgetA.form.newTitle', { month: monthNameFull(month), year })} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <WhoSpentPicker value={addedBy} onChange={setAddedBy} />
        {lessonTemplate && (
          <button type="button" onClick={() => setLessonsOpen(true)}
            className="w-full flex items-center justify-between gap-2 rounded-xl border border-blue-200 dark:border-blue-400/30 bg-blue-50 dark:bg-blue-400/10 px-3 py-2 text-left">
            <span className="text-sm text-blue-800 dark:text-blue-300">{t('lessons.entryHint')}</span>
            <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">{t('lessons.open')} →</span>
          </button>
        )}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('budgetA.form.namePh')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.category')}</label>
            <select
              value={categoryId}
              onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.subcategory')}</label>
            <select
              value={subcategoryId}
              onChange={(e) => setSubcategoryId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('budgetA.form.none')}</option>
              {availableSubs.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.planned')}</label>
            <AmountInput value={plannedAmount} onChange={setPlannedAmount} className="w-full" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.dueDay')}</label>
            <input
              type="number"
              min={1}
              max={31}
              value={dueDayOfMonth}
              onChange={(e) => setDueDayOfMonth(e.target.value)}
              placeholder={t('budgetA.form.dueDayPh')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <LimitHint month={{ year, month }} categoryId={categoryId} subcategoryId={subcategoryId} amount={entry?.isPaid ? actualAmount : plannedAmount} entry={entry} />

        {entry?.isPaid && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.paid')}</label>
            <AmountInput value={actualAmount} onChange={setActualAmount} className="w-full" />
          </div>
        )}

        {entry?.isPaid && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="entry-paid-date" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.paidDate')}</label>
              <input
                id="entry-paid-date"
                type="date"
                value={paidDate}
                max={getTodayISO()}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="entry-paid-time" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.paidTime')}</label>
              <input
                id="entry-paid-time"
                type="time"
                value={paidTime}
                onChange={(e) => setPaidTime(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.comment')}</label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('budgetA.form.commentPh')}
            rows={2}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>

        {cards.length > 0 && !entry?.linkedCreditCardId && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.form.card')}</label>
            <select
              value={creditCardId}
              onChange={(e) => setCreditCardId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('budgetA.form.direct')}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>💳 {c.name}{c.lastFour ? ` •••• ${c.lastFour}` : ''}</option>
              ))}
            </select>
            {creditCardId && <p className="text-xs text-violet-500 dark:text-violet-400 mt-1">{t('budgetA.form.cardNote')}</p>}
          </div>
        )}

        {editsSource && entry && !creditCardId && (
          <PaidFromFields entryId={entry.id} amount={actualAmount} wallet={wallet} setWallet={setWallet} fromCaixinha={fromCaixinha} setFromCaixinha={setFromCaixinha} />
        )}

        {belowRefunded && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t('refund.belowRefunded', { amount: formatBRL(refunded) })}</p>
        )}
        {entry && canRefund(entry, entries, getTodayISO()) && (
          <button
            type="button"
            onClick={() => setRefunding(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-400 rounded-xl py-2 text-sm font-medium hover:bg-emerald-50 hover:dark:bg-emerald-400/10 transition-colors"
          >
            <Undo2 size={14} /> {t('refund.actionTitle')}
          </button>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || plannedAmount <= 0 || belowRefunded || (editsSource && !!entry && !wallet && !creditCardId && !caixinhaSplitValid(entry.id, actualAmount, fromCaixinha, caixinhas))}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {entry ? t('common.save') : t('budgetA.form.add')}
          </button>
        </div>
      </form>
      {lessonsOpen && lessonTemplate && (
        <LessonsModal template={lessonTemplate} year={year} month={month} onClose={() => { setLessonsOpen(false); onClose(); }} />
      )}
    </Modal>
  );
}
