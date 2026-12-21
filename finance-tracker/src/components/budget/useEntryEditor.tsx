import { useState, type ReactNode } from 'react';
import { EntryForm } from './EntryForm';
import { PayModal } from './PayModal';
import { ConfirmDeleteEntry } from './ConfirmDeleteEntry';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { useFinancialStore } from '../../store/financialStore';
import type { MonthlyEntry } from '../../types';

type Mode = 'edit' | 'pay' | 'delete' | 'promote';

export function nextMonthOf(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export interface EntryEditor {
  /** Edit form — QuickExpenseForm for an avulso, EntryForm for a planned entry. */
  edit: (e: MonthlyEntry) => void;
  /** PayModal (full/partial). Clicking an already-paid entry un-pays it, like the budget rows. */
  pay: (e: MonthlyEntry) => void;
  /** Delete with the shared confirm step. */
  remove: (e: MonthlyEntry) => void;
  /** Avulso → a new planned entry for next month, prefilled. */
  promote: (e: MonthlyEntry) => void;
  /** Render once; holds whichever modal is open. */
  element: ReactNode;
}

/**
 * The one place a lançamento list gets its edit / pay / delete / promote
 * modals from (CategoryEntriesModal, the category page). The entry is looked
 * up by id on every render, so a modal opened after an edit never shows the
 * stale copy the list row had.
 */
export function useEntryEditor(): EntryEditor {
  const { entries, addEntry, updateEntry, deleteEntry, togglePaid, recordPayment, resetPayment } = useFinancialStore();
  const [open, setOpen] = useState<{ id: string; mode: Mode } | null>(null);
  const close = () => setOpen(null);
  const entry = open ? entries.find((e) => e.id === open.id) : undefined;

  let element: ReactNode = null;
  if (open && entry) {
    if (open.mode === 'edit') {
      element = entry.isQuickExpense ? (
        <QuickExpenseForm entry={entry} onClose={close} />
      ) : (
        <EntryForm year={entry.year} month={entry.month} entry={entry} onSave={(data) => updateEntry(entry.id, data)} onClose={close} />
      );
    } else if (open.mode === 'pay') {
      element = (
        <PayModal
          entry={entry}
          onConfirm={(amount, complete, date, native) => recordPayment(entry.id, amount, complete, date, native)}
          onReset={() => resetPayment(entry.id)}
          onClose={close}
        />
      );
    } else if (open.mode === 'delete') {
      element = (
        <ConfirmDeleteEntry
          entry={entry}
          onConfirm={() => {
            deleteEntry(entry.id);
            close();
          }}
          onCancel={close}
        />
      );
    } else {
      const next = nextMonthOf(entry.year, entry.month);
      element = (
        <EntryForm
          year={next.year}
          month={next.month}
          initial={{
            name: entry.name,
            categoryId: entry.categoryId,
            subcategoryId: entry.subcategoryId,
            plannedAmount: entry.actualAmount ?? entry.plannedAmount,
          }}
          onSave={(data) => addEntry(data)}
          onClose={close}
        />
      );
    }
  }

  return {
    edit: (e) => setOpen({ id: e.id, mode: 'edit' }),
    pay: (e) => (e.isPaid ? togglePaid(e.id) : setOpen({ id: e.id, mode: 'pay' })),
    remove: (e) => setOpen({ id: e.id, mode: 'delete' }),
    promote: (e) => setOpen({ id: e.id, mode: 'promote' }),
    element,
  };
}
