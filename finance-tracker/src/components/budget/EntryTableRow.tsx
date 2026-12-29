import { useState } from 'react';
import { CheckCircle2, Circle, CircleDot, Pencil, Trash2, AlertCircle, ArrowRightCircle } from 'lucide-react';
import type { MonthlyEntry } from '../../types';
import { foreignWalletIdOf } from '../../selectors/walletSelectors';
import { walletLabel } from '../../store/foreignWalletStore';
import { formatBRL } from '../../utils/formatters';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { entryStatus } from '../../selectors/monthSelectors';
import { entryNameTrend, subcategoryTrend, hasPastTrend } from '../../selectors/entryTrendSelectors';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { PayModal } from './PayModal';
import { EntryForm } from './EntryForm';
import { MoveEntryModal } from './MoveEntryModal';
import { ConfirmDeleteEntry } from './ConfirmDeleteEntry';
import { RefundButton } from '../refund/RefundButton';
import { RefundBadge } from '../refund/RefundBadge';
import { AddedByBadge } from '../shared/AddedByBadge';
import { t } from '../../i18n';
import { lazyModal } from '../../shell/lazyChart';

const TrendModal = lazyModal(() => import('./TrendModal'), 'TrendModal');

interface Props {
  entry: MonthlyEntry;
  showCategory?: boolean; // show emoji+color dot when not inside a category group
  /** Already guardado in a caixinha for this (unpaid) lançamento — a hint to take it from there. */
  fromCaixinha?: number;
}

export function EntryTableRow({ entry, showCategory = false, fromCaixinha = 0 }: Props) {
  const { getCategoryById, subcategories } = useCategoryStore();
  const { entries: allEntries, togglePaid, recordPayment, resetPayment, updateEntry, deleteEntry, moveEntry } = useFinancialStore();
  const [showPay, setShowPay] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showNameTrend, setShowNameTrend] = useState(false);
  const [showSubTrend, setShowSubTrend] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { year: cy, month: cm } = getCurrentYearMonth();
  const status = entryStatus(entry, cy, cm);
  const category = getCategoryById(entry.categoryId);
  const subcategory = entry.subcategoryId
    ? subcategories.find((s) => s.id === entry.subcategoryId)
    : undefined;

  // Only worth showing "see history" when this same expense (or subcategory)
  // has actually shown up in more than one month — otherwise there's no trend
  // to speak of yet.
  const nameTrendPoints = entryNameTrend(allEntries, entry.name, entry.categoryId);
  const hasNameTrend = hasPastTrend(nameTrendPoints);
  const subTrendPoints = entry.subcategoryId ? subcategoryTrend(allEntries, entry.subcategoryId) : [];
  const hasSubTrend = hasPastTrend(subTrendPoints);

  // Card charges use violet palette when confirmed; only direct payments use green
  const isCardCharge = !!entry.creditCardId && !entry.linkedCreditCardId;
  const isPartial = !entry.isPaid && (entry.actualAmount ?? 0) > 0;
  const rowBg = entry.isPaid
    ? (isCardCharge ? 'bg-violet-50/30 dark:bg-violet-400/10' : 'bg-emerald-50/30 dark:bg-emerald-400/10')
    : isPartial ? 'bg-amber-50/30 dark:bg-amber-400/10'
    : status === 'overdue' ? 'bg-red-50/40 dark:bg-red-400/10' : '';

  return (
    <>
      <tr className={`border-b border-slate-50 dark:border-slate-800/60 group hover:bg-slate-50/60 hover:dark:bg-slate-800/60 transition-colors ${rowBg}`}>
        {/* Paid toggle */}
        <td className="pl-4 pr-2 py-2 w-8">
          <button
            onClick={() => { if (entry.isPaid) togglePaid(entry.id); else setShowPay(true); }}
            className="flex items-center justify-center"
            title={
              isCardCharge && !entry.isPaid ? t('budgetA.row.confirmCard')
              : entry.isPaid ? t('budgetA.row.unmark')
              : isPartial ? t('budgetA.row.partial', { paid: formatBRL(entry.actualAmount ?? 0), total: formatBRL(entry.plannedAmount) })
              : t('budgetA.row.markPaid')
            }
          >
            {entry.isPaid
              ? <CheckCircle2 size={17} className={isCardCharge ? 'text-violet-500 dark:text-violet-400' : 'text-emerald-500 dark:text-emerald-400'} />
              : isPartial
              ? <CircleDot size={17} className="text-amber-500 dark:text-amber-400" />
              : status === 'overdue'
              ? <AlertCircle size={17} className="text-red-400" />
              : <Circle size={17} className="text-slate-300 dark:text-slate-600 hover:text-blue-400 transition-colors" />
            }
          </button>
        </td>

        {/* Name — with optional category emoji prefix */}
        <td className="px-2 py-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {showCategory && category?.icon && (
              <span className="text-sm flex-shrink-0">{category.icon}</span>
            )}
            <span
              onClick={hasNameTrend ? () => setShowNameTrend(true) : undefined}
              title={hasNameTrend ? t('budgetA.row.history') : undefined}
              className={`text-sm truncate max-w-[160px] ${hasNameTrend ? 'cursor-pointer hover:underline decoration-dotted' : ''} ${
                entry.isPaid
                  ? isCardCharge ? 'text-violet-400' : 'line-through text-slate-400 dark:text-slate-500'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {entry.name}
            </span>
            <AddedByBadge personId={entry.addedBy} size="xs" />
            <RefundBadge entry={entry} />
            {entry.templateId && (
              <span className="flex-shrink-0 text-xs text-blue-400" title={t('budgetA.row.recurringTitle')}>🔁</span>
            )}
            {entry.isTaxPrediction && !entry.isPaid && (
              <span className="flex-shrink-0 text-xs text-slate-400 dark:text-slate-500" title={t('budgetA.row.taxPrediction')}>🔮</span>
            )}
            {entry.installmentPlanId && (
              <span className="flex-shrink-0 text-xs text-violet-400" title={t('budgetA.row.installmentPlan')}>📊</span>
            )}
            {fromCaixinha > 0 && !entry.isPaid && (
              <span className="flex-shrink-0 text-xs px-1.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-300 font-medium" title={t('budgetA.row.caixinhaTitle')}>
                🐷 {formatBRL(fromCaixinha)} {t('budgetA.row.fromCaixinha')}
              </span>
            )}
            {entry.creditCardId && !entry.linkedCreditCardId && (
              <span className="flex-shrink-0 text-xs text-violet-500 dark:text-violet-400" title={t('budgetA.row.cardTitle')}>💳</span>
            )}
            {foreignWalletIdOf(entry) && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-cyan-50 dark:bg-cyan-400/10 text-cyan-800 dark:text-cyan-300 font-medium flex-shrink-0">💳 {walletLabel(foreignWalletIdOf(entry)!)}</span>
            )}
            {entry.linkedCreditCardId && (
              <span className="flex-shrink-0 text-xs font-medium text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-400/10 px-1 rounded" title={t('budgetA.row.billTitle')}>{t('budgetA.row.bill')}</span>
            )}
            {entry.comment && (
              <span title={entry.comment} className="flex-shrink-0 text-slate-300 dark:text-slate-600 cursor-help text-xs">💬</span>
            )}
          </div>
        </td>

        {/* Subcategory */}
        <td className="px-2 py-2 text-xs text-slate-400 dark:text-slate-500 max-w-[120px]">
          <span
            onClick={hasSubTrend ? () => setShowSubTrend(true) : undefined}
            title={hasSubTrend ? t('budgetA.row.history') : undefined}
            className={`truncate block ${hasSubTrend ? 'cursor-pointer hover:underline decoration-dotted' : ''}`}
          >
            {subcategory?.name ?? '—'}
          </span>
        </td>

        {/* Due day */}
        <td className="px-2 py-2 text-center w-14">
          {entry.dueDayOfMonth ? (
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
              status === 'overdue' ? 'bg-red-100 dark:bg-red-400/10 text-red-600 dark:text-red-400'
              : entry.dueDayOfMonth <= 5 ? 'bg-amber-100 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}>
              {entry.dueDayOfMonth}
            </span>
          ) : (
            <span className="text-slate-200 dark:text-slate-500">—</span>
          )}
        </td>

        {/* Planned */}
        <td className="px-2 py-2 text-right text-sm font-medium text-slate-700 dark:text-slate-200 w-28">
          {formatBRL(entry.plannedAmount)}
        </td>

        {/* Paid amount */}
        <td className="px-2 py-2 text-right w-28">
          {entry.isPaid
            ? <span className={`text-sm font-medium ${isCardCharge ? 'text-violet-600 dark:text-violet-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {isCardCharge && <span className="text-xs mr-0.5">💳</span>}
                {formatBRL(entry.actualAmount ?? entry.plannedAmount)}
              </span>
            : isPartial
            ? <span className="text-xs font-medium text-amber-600 dark:text-amber-400" title={t('budgetA.row.remaining', { amount: formatBRL(entry.plannedAmount - (entry.actualAmount ?? 0)) })}>
                {formatBRL(entry.actualAmount ?? 0)}
              </span>
            : <span className="text-slate-200 dark:text-slate-500 text-sm">—</span>
          }
        </td>

        {/* Actions */}
        <td className="pr-3 pl-1 py-2 w-20">
          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
            <RefundButton entry={entry} className="p-1 rounded" />
            <button onClick={() => setShowMove(true)} title={t('budgetA.move.title')} className="p-1 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded transition-colors">
              <ArrowRightCircle size={13} />
            </button>
            <button onClick={() => setShowEdit(true)} title={t('common.edit')} className="p-1 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded transition-colors">
              <Pencil size={13} />
            </button>
            <button onClick={() => setConfirmDelete(true)} title={t('common.delete')} className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded transition-colors">
              <Trash2 size={13} />
            </button>
          </div>
        </td>
      </tr>

      {showPay && (
        <PayModal
          entry={entry}
          onConfirm={(amt, complete, date, native) => recordPayment(entry.id, amt, complete, date, native)}
          onReset={() => resetPayment(entry.id)}
          onClose={() => setShowPay(false)}
        />
      )}
      {showEdit && (
        <EntryForm
          year={entry.year} month={entry.month} entry={entry}
          onSave={(data) => updateEntry(entry.id, data)}
          onClose={() => setShowEdit(false)}
        />
      )}
      {showMove && (
        <MoveEntryModal
          entry={entry}
          onMove={(year, month) => moveEntry(entry.id, year, month)}
          onClose={() => setShowMove(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmDeleteEntry
          entry={entry}
          onConfirm={() => { setConfirmDelete(false); deleteEntry(entry.id); }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {showNameTrend && (
        <TrendModal title={entry.name} icon={category?.icon} points={nameTrendPoints} onClose={() => setShowNameTrend(false)} />
      )}
      {showSubTrend && subcategory && (
        <TrendModal title={subcategory.name} icon={category?.icon} points={subTrendPoints} onClose={() => setShowSubTrend(false)} />
      )}
    </>
  );
}
