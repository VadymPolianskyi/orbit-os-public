import { useState } from 'react';
import { CheckCircle2, Circle, CircleDot, Pencil, Trash2, MessageSquare, AlertCircle, ArrowRightCircle } from 'lucide-react';
import type { MonthlyEntry } from '../../types';
import { foreignWalletIdOf } from '../../selectors/walletSelectors';
import { walletLabel } from '../../store/foreignWalletStore';
import { formatBRL } from '../../utils/formatters';
import { CategoryBadge } from '../shared/CategoryBadge';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { entryStatus } from '../../selectors/monthSelectors';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { PayModal } from './PayModal';
import { EntryForm } from './EntryForm';
import { MoveEntryModal } from './MoveEntryModal';
import { ConfirmDeleteEntry } from './ConfirmDeleteEntry';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { RefundButton } from '../refund/RefundButton';
import { RefundBadge } from '../refund/RefundBadge';
import { AddedByBadge } from '../shared/AddedByBadge';
import { t } from '../../i18n';

interface Props {
  entry: MonthlyEntry;
}

export function EntryRow({ entry }: Props) {
  const { getCategoryById } = useCategoryStore();
  const { togglePaid, recordPayment, resetPayment, updateEntry, deleteEntry, moveEntry } = useFinancialStore();
  const [showPayModal, setShowPayModal] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showComment, setShowComment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const category = getCategoryById(entry.categoryId);
  // A fatura a caixinha holds money for: say how much to take out of it.
  const fromCaixinha = useCaixinhaPlan().plan.coverByEntry.get(entry.id)?.total ?? 0;
  const { year: cy, month: cm } = getCurrentYearMonth();
  const status = entryStatus(entry, cy, cm);

  // Card charges use violet palette when confirmed; only direct payments use green
  const isCardCharge = !!entry.creditCardId && !entry.linkedCreditCardId;
  const isPartial = !entry.isPaid && (entry.actualAmount ?? 0) > 0;

  const statusColors: Record<string, string> = {
    paid: isCardCharge ? 'bg-violet-50 dark:bg-violet-400/10' : 'bg-emerald-50 dark:bg-emerald-400/10',
    overdue: 'bg-red-50 dark:bg-red-400/10',
    upcoming: 'bg-white dark:bg-slate-900',
    future: 'bg-slate-50 dark:bg-slate-800/50',
  };
  const rowClass = isPartial ? 'bg-amber-50 dark:bg-amber-400/10' : statusColors[status];

  function handlePayClick() {
    if (entry.isPaid) {
      togglePaid(entry.id);
    } else {
      setShowPayModal(true);
    }
  }

  return (
    <>
      <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border border-slate-100 dark:border-slate-800 ${rowClass} group`}>
        <button
          onClick={handlePayClick}
          className="flex-shrink-0 transition-colors"
          title={
            entry.isPaid ? t('budgetA.row.unmark')
            : isCardCharge ? t('budgetA.row.confirmCard')
            : isPartial ? t('budgetA.row.partial', { paid: formatBRL(entry.actualAmount ?? 0), total: formatBRL(entry.plannedAmount) })
            : t('budgetA.row.markPaid')
          }
        >
          {entry.isPaid ? (
            <CheckCircle2 size={20} className={isCardCharge ? 'text-violet-500 dark:text-violet-400' : 'text-emerald-500 dark:text-emerald-400'} />
          ) : isPartial ? (
            <CircleDot size={20} className="text-amber-500 dark:text-amber-400" />
          ) : status === 'overdue' ? (
            <AlertCircle size={20} className="text-red-400" />
          ) : (
            <Circle size={20} className="text-slate-300 dark:text-slate-600 hover:text-blue-400" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-sm font-medium truncate ${
              entry.isPaid
                ? isCardCharge ? 'text-violet-500 dark:text-violet-400' : 'line-through text-slate-400 dark:text-slate-500'
                : 'text-slate-800 dark:text-slate-100'
            }`}>
              {entry.name}
            </span>
            <AddedByBadge personId={entry.addedBy} />
            <RefundBadge entry={entry} />
            {entry.templateId && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-400/10 text-blue-500 dark:text-blue-400 font-medium flex-shrink-0" title={t('budgetA.row.fromTemplate')}>
                🔁 {t('budgetA.row.recurring')}
              </span>
            )}
            {entry.installmentPlanId && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-500 dark:text-violet-400 font-medium flex-shrink-0" title={t('budgetA.row.installmentTitle')}>
                📊 {t('budgetA.row.installment')}
              </span>
            )}
            {entry.creditCardId && !entry.linkedCreditCardId && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400 font-medium flex-shrink-0" title={t('budgetA.row.cardTitle')}>
                💳 {t('budgetA.row.card')}
              </span>
            )}
            {foreignWalletIdOf(entry) && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-cyan-50 dark:bg-cyan-400/10 text-cyan-800 dark:text-cyan-300 font-medium flex-shrink-0">💳 {walletLabel(foreignWalletIdOf(entry)!)}</span>
            )}
            {entry.linkedCreditCardId && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:text-violet-400 font-semibold flex-shrink-0" title={t('budgetA.row.billTitle')}>
                💳 {t('budgetA.row.bill')}
              </span>
            )}
            {(entry.advanceCredits?.length ?? 0) > 0 && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-300 font-medium flex-shrink-0" title={t('budgetA.row.advancedTitle')}>
                −{formatBRL(entry.advanceCredits!.reduce((s, c) => s + c.amount, 0))} {t('budgetA.row.advanced')}
              </span>
            )}
            {fromCaixinha > 0 && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-300 font-medium flex-shrink-0" title={t('budgetA.row.caixinhaTitle')}>
                🐷 {formatBRL(fromCaixinha)} {t('budgetA.row.fromCaixinha')}
              </span>
            )}
            {entry.dueDayOfMonth && !entry.isPaid && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full flex-shrink-0 ${status === 'overdue' ? 'bg-red-100 dark:bg-red-400/10 text-red-600 dark:text-red-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                {t('budgetA.row.day', { day: entry.dueDayOfMonth })}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <CategoryBadge category={category} />
            {entry.comment && (
              <button
                onClick={() => setShowComment(!showComment)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300"
                title={entry.comment}
              >
                <MessageSquare size={12} />
              </button>
            )}
          </div>
          {showComment && entry.comment && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 bg-slate-50 dark:bg-slate-800/50 rounded px-2 py-1">{entry.comment}</p>
          )}
        </div>

        <div className="text-right flex-shrink-0">
          <div className={`text-sm font-semibold ${
            entry.isPaid
              ? isCardCharge ? 'text-violet-600 dark:text-violet-400' : 'text-emerald-600 dark:text-emerald-400'
              : isPartial ? 'text-amber-600 dark:text-amber-400'
              : 'text-slate-800 dark:text-slate-100'
          }`}>
            {entry.isPaid && isCardCharge && <span className="text-xs mr-0.5">💳</span>}
            {formatBRL(entry.isPaid || isPartial ? (entry.actualAmount ?? entry.plannedAmount) : entry.plannedAmount)}
          </div>
          {entry.isPaid && entry.actualAmount !== undefined && entry.actualAmount !== entry.plannedAmount && (
            <div className="text-xs text-slate-400 dark:text-slate-500 line-through">{formatBRL(entry.plannedAmount)}</div>
          )}
          {isPartial && (
            <div className="text-xs text-slate-400 dark:text-slate-500">{t('budgetA.row.of', { total: formatBRL(entry.plannedAmount) })}</div>
          )}
        </div>

        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <RefundButton entry={entry} size={14} />
          <button
            onClick={() => setShowMove(true)}
            title={t('budgetA.move.title')}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
          >
            <ArrowRightCircle size={14} />
          </button>
          <button
            onClick={() => setShowEdit(true)}
            title={t('common.edit')}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            title={t('common.delete')}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded-lg transition-colors"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {showPayModal && (
        <PayModal
          entry={entry}
          onConfirm={(amount, complete, date, native) => recordPayment(entry.id, amount, complete, date, native)}
          onReset={() => resetPayment(entry.id)}
          onClose={() => setShowPayModal(false)}
        />
      )}
      {showEdit && (
        <EntryForm
          year={entry.year}
          month={entry.month}
          entry={entry}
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
    </>
  );
}
