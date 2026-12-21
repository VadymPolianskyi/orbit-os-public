import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import type { MonthlyEntry } from '../../types';
import { t } from '../../i18n';

interface Props {
  entry: MonthlyEntry;
  onMove: (year: number, month: number) => void;
  onClose: () => void;
}

export function MoveEntryModal({ entry, onMove, onClose }: Props) {
  // Default target is next month — the common "postpone this bill" case
  const defaultMonth = entry.month === 12 ? 1 : entry.month + 1;
  const defaultYear = entry.month === 12 ? entry.year + 1 : entry.year;
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);

  function prev() {
    if (month === 1) { setMonth(12); setYear((y) => y - 1); }
    else setMonth((m) => m - 1);
  }

  function next() {
    if (month === 12) { setMonth(1); setYear((y) => y + 1); }
    else setMonth((m) => m + 1);
  }

  const isSameMonth = year === entry.year && month === entry.month;
  const isTemplateLinked = !!entry.templateId;
  const isInstallmentLinked = !!entry.installmentPlanId;

  function handleConfirm() {
    if (isSameMonth) return;
    onMove(year, month);
    onClose();
  }

  return (
    <Modal title={t('budgetA.move.title')} onClose={onClose} size="sm">
      <div className="space-y-4">
        <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl px-4 py-3">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{entry.name}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('budgetA.move.currently', { month: monthNameFull(entry.month), year: entry.year })} · {formatBRL(entry.plannedAmount)}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('budgetA.move.newMonth')}</label>
          <div className="flex items-center justify-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <button type="button" onClick={prev} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={18} className="text-slate-500 dark:text-slate-400" />
            </button>
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 min-w-[140px] text-center">
              {monthNameFull(month)} {year}
            </span>
            <button type="button" onClick={next} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={18} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
        </div>

        {(isTemplateLinked || isInstallmentLinked) && (
          <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-400/10 border border-amber-100 dark:border-amber-400/20 rounded-lg px-3 py-2">
            {isTemplateLinked
              ? t('budgetA.move.templateNote', { month: monthNameFull(entry.month) })
              : t('budgetA.move.installmentNote')}
          </p>
        )}

        {isSameMonth && (
          <p className="text-xs text-slate-400 dark:text-slate-500">{t('budgetA.move.sameMonth')}</p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSameMonth}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {t('budgetA.move.confirm')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
