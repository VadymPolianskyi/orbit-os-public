import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Clock, CreditCard } from 'lucide-react';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { EntryRow } from '../budget/EntryRow';
import { EmptyState } from '../shared/EmptyState';
import { dueThisMonth, overdueEntries } from '../../selectors/monthSelectors';
import { formatBRL } from '../../utils/formatters';
import { foreignWalletIdOf } from '../../selectors/walletSelectors';
import type { MonthlyEntry } from '../../types';
import { t } from '../../i18n';

interface Props {
  year: number;
  month: number;
}

// A credit card charge or its consolidated bill — both get auto-debited, so
// they're not something the user needs to see in a "still need to pay" list.
function isCardEntry(entry: MonthlyEntry): boolean {
  return !!entry.creditCardId || !!entry.linkedCreditCardId;
}

export function DueThisMonth({ year, month }: Props) {
  const { getEntriesForMonth } = useFinancialStore();
  const { categories } = useCategoryStore();
  const entries = getEntriesForMonth(year, month);
  const allDue = dueThisMonth(entries, year, month);
  const allOverdue = overdueEntries(entries, year, month);

  // Credit card items are hidden by default — they're auto-charged, not
  // something the user acts on individually, so showing them by default is
  // just noise. A toggle reveals them again for whoever wants the full list.
  const [showCreditCards, setShowCreditCards] = useState(false);
  const cardEntryCount = allDue.filter(isCardEntry).length;

  const due = showCreditCards ? allDue : allDue.filter((e) => !isCardEntry(e));
  const overdue = showCreditCards ? allOverdue : allOverdue.filter((e) => !isCardEntry(e));
  // A bill charged to a card in another currency is to confirm, but no money leaves the account.
  const totalDue = due.filter((e) => !foreignWalletIdOf(e)).reduce((s, e) => s + e.plannedAmount, 0);
  const overdueCatIds = new Set(overdue.map((e) => e.categoryId));

  // Build groups in categories order
  const groups = categories
    .map((cat) => ({ cat, items: due.filter((e) => e.categoryId === cat.id) }))
    .filter((g) => g.items.length > 0);
  // Entries whose category no longer exists
  const knownCatIds = new Set(categories.map((c) => c.id));
  const orphans = due.filter((e) => !knownCatIds.has(e.categoryId));

  // Collapsed by default so the list opens as totals, not a wall of rows —
  // categories with an overdue item start expanded since those need attention now.
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(overdueCatIds));

  function toggleGroup(catId: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Clock size={17} className="text-slate-500 dark:text-slate-400" />
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('dash.dueTitle')}</h2>
          {due.length > 0 && (
            <span className="bg-blue-100 dark:bg-blue-400/10 text-blue-700 dark:text-blue-400 text-xs font-medium px-2 py-0.5 rounded-full">
              {due.length}
            </span>
          )}
        </div>
        {due.length > 0 && (
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formatBRL(totalDue)}</span>
        )}
      </div>

      <div className="p-4">
        {cardEntryCount > 0 && (
          <button
            onClick={() => setShowCreditCards((v) => !v)}
            title={t('dash.cardHint')}
            className="mb-3 w-full flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-xl px-3 py-2 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <CreditCard size={14} />
              {showCreditCards
                ? t('dash.cardShowing', { count: cardEntryCount })
                : t('dash.cardHidden', { count: cardEntryCount })}
            </span>
            <span className="text-blue-500 dark:text-blue-400 font-medium">{showCreditCards ? t('dash.hide') : t('dash.show')}</span>
          </button>
        )}

        {overdue.length > 0 && (
          <div className="mb-3 flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-400/10 rounded-xl px-3 py-2">
            <AlertCircle size={15} />
            <span className="font-medium">{t('dash.overdue', { count: overdue.length })}</span>
          </div>
        )}

        {due.length === 0 ? (
          <EmptyState
            icon="✅"
            title={t('dash.allClear')}
            description={t('dash.allClearDesc')}
          />
        ) : (
          <div className="space-y-3">
            {groups.map(({ cat, items }) => {
              const groupTotal = items.reduce((s, e) => s + e.plannedAmount, 0);
              const isExpanded = expandedGroups.has(cat.id);
              return (
                <div key={cat.id}>
                  {/* Category header — click to expand/collapse */}
                  <div
                    onClick={() => toggleGroup(cat.id)}
                    className="flex items-center justify-between px-2 py-1.5 rounded-lg mb-1.5 cursor-pointer select-none hover:brightness-95 dark:hover:brightness-110 transition-[filter]"
                    style={{ backgroundColor: cat.color + '10' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{cat.icon}</span>
                      <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: cat.color }}>
                        {cat.name}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500">{t('dash.items', { count: items.length })}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium" style={{ color: cat.color }}>
                        {formatBRL(groupTotal)}
                      </span>
                      {isExpanded
                        ? <ChevronUp size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
                        : <ChevronDown size={13} className="text-slate-400 dark:text-slate-500 flex-shrink-0" />
                      }
                    </div>
                  </div>
                  {/* Entries — hidden when the group is collapsed */}
                  {isExpanded && (
                    <div className="space-y-1.5 pl-1">
                      {items.map((e) => <EntryRow key={e.id} entry={e} />)}
                    </div>
                  )}
                </div>
              );
            })}
            {orphans.map((e) => <EntryRow key={e.id} entry={e} />)}
          </div>
        )}
      </div>
    </div>
  );
}
