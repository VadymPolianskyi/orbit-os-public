import { CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { RefundButton } from '../refund/RefundButton';
import { RefundBadge } from '../refund/RefundBadge';
import { useEntryEditor, nextMonthOf } from '../budget/useEntryEditor';
import { useFinancialStore } from '../../store/financialStore';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import { newestFirst } from '../../utils/entryTime';
import type { MonthlyEntry } from '../../types';
import { t } from '../../i18n';
import { isWalletReturn } from '../../selectors/walletSelectors';

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export interface EntriesTarget {
  categoryId: string;
  subcategoryId?: string;
  label: string; // "Casa" or "Casa › Aluguel/Financ."
  // When set, only lançamentos for this one month are shown — used when
  // opened from a period-scoped view (e.g. Insights' Mensal tab). Omitted
  // entirely (Categories.tsx usage) shows every lançamento ever, any month.
  year?: number;
  month?: number;
}

interface Props {
  target: EntriesTarget;
  onClose: () => void;
}

function dateOf(e: MonthlyEntry): string {
  if (e.paidDate) return e.paidDate;
  return `${e.year}-${String(e.month).padStart(2, '0')}-${String(e.dueDayOfMonth ?? 1).padStart(2, '0')}`;
}

export function CategoryEntriesModal({ target, onClose }: Props) {
  const entries = useFinancialStore((s) => s.entries);
  const editor = useEntryEditor();

  const matching = newestFirst(
    entries.filter(
      (e) =>
        e.categoryId === target.categoryId &&
        (target.subcategoryId === undefined || e.subcategoryId === target.subcategoryId) &&
        (target.year === undefined || e.year === target.year) &&
        (target.month === undefined || e.month === target.month)
    ),
    (e) => ({ date: dateOf(e), time: e.paidTime }),
  );

  return (
    <>
      <Modal title={target.label} onClose={onClose} size="lg">
        <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2 mb-4">
          {t('bcat.entriesHint', { count: matching.length })}
        </p>

        {matching.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-8">{t('bcat.noEntries')}</p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800/60 -mx-6">
            {matching.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-6 py-2.5 group hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
                <span className="text-xs text-slate-400 dark:text-slate-500 w-20 flex-shrink-0">
                  {e.isQuickExpense ? (
                    <span className="text-amber-500 dark:text-amber-400 font-medium">{t('bcat.oneOff')}</span>
                  ) : (
                    e.paidDate ? formatShortDate(e.paidDate) : `${monthName(e.month)}/${e.year}`
                  )}
                  {e.paidDate && (e.isQuickExpense || e.paidTime) && (
                    <span className="block tabular-nums">
                      {[e.isQuickExpense && formatShortDate(e.paidDate).slice(0, 5), e.paidTime].filter(Boolean).join(' ')}
                    </span>
                  )}
                </span>
                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                  <span className={`text-sm truncate ${e.isPaid && !e.refundOf && !isWalletReturn(e) ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-700 dark:text-slate-200'}`}>
                    {e.name}
                  </span>
                  <RefundBadge entry={e} />
                  {e.templateId && <span className="flex-shrink-0 text-xs" title={t('bcat.recurringT')}>🔁</span>}
                  {e.installmentPlanId && <span className="flex-shrink-0 text-xs" title={t('bcat.installmentT')}>📊</span>}
                </div>
                <span className={`text-sm font-medium flex-shrink-0 ${e.isPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>
                  {formatBRL(e.actualAmount ?? e.plannedAmount)}
                </span>
                <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  <RefundButton entry={e} />
                  {e.isQuickExpense && !e.refundOf && !isWalletReturn(e) && (
                    <button
                      onClick={() => editor.promote(e)}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 hover:bg-emerald-50 hover:dark:bg-emerald-400/10 rounded-lg transition-colors"
                      title={t('bcat.planFor', { month: monthNameFull(nextMonthOf(e.year, e.month).month) })}
                    >
                      <CalendarPlus size={13} />
                    </button>
                  )}
                  <button
                    onClick={() => editor.edit(e)}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
                    title={t('common.edit')}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => editor.remove(e)}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded-lg transition-colors"
                    title={t('common.delete')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {editor.element}
    </>
  );
}
