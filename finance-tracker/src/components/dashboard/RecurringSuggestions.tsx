import { Repeat, X } from 'lucide-react';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useSuggestionStore } from '../../store/suggestionStore';
import { detectRecurringSuggestions } from '../../selectors/recurringSuggestions';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

// Surfaces expenses you've logged by hand (via "Registrar gasto") that look
// like they're actually a recurring monthly bill — same thing, same rough
// amount, same rough day, several months running — so you don't have to
// notice the pattern yourself before getting the benefit of a template
// (auto-generated each month, shows up in planning).
export function RecurringSuggestions() {
  const { entries, updateEntry } = useFinancialStore();
  const { templates, addTemplate } = useTemplateStore();
  const { categories } = useCategoryStore();
  const { dismissedSignatures, dismissSuggestion } = useSuggestionStore();

  const suggestions = detectRecurringSuggestions(entries, templates, dismissedSignatures);

  if (suggestions.length === 0) return null;

  function handleCreateTemplate(s: ReturnType<typeof detectRecurringSuggestions>[number]) {
    const templateId = addTemplate({
      name: s.name,
      categoryId: s.categoryId,
      subcategoryId: s.subcategoryId,
      plannedAmount: s.averageAmount,
      isRecurring: true,
      recurringMonths: [],
      recurringYears: [],
      dueDayOfMonth: s.averageDayOfMonth,
    });
    // Link the months that already have this expense logged so the template
    // doesn't immediately generate a duplicate unpaid entry alongside them —
    // it'll only auto-generate for months that don't have one yet.
    for (const entryId of s.entryIds) {
      updateEntry(entryId, { templateId });
    }
    dismissSuggestion(s.signature);
  }

  return (
    <div className="bg-amber-50 dark:bg-amber-400/10 border border-amber-100 dark:border-amber-400/20 rounded-2xl p-4 mb-5">
      <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-1.5 mb-3">
        <Repeat size={15} /> {t('dash.recurringTitle')}
      </h3>
      <div className="space-y-2">
        {suggestions.map((s) => {
          const cat = categories.find((c) => c.id === s.categoryId);
          return (
            <div key={s.signature} className="bg-white dark:bg-slate-900 border border-amber-100 dark:border-amber-400/20 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
              <div className="text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">{cat?.icon} {s.name}</span>
                <span className="text-slate-400 dark:text-slate-500">
                  {' '}— {t('dash.recurringSeen', { months: s.distinctMonths, amount: formatBRL(s.averageAmount) })}
                  {s.averageDayOfMonth ? t('dash.recurringDay', { day: s.averageDayOfMonth }) : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCreateTemplate(s)}
                  className="text-xs font-medium bg-amber-600 text-white px-3 py-1.5 rounded-lg hover:bg-amber-700 transition-colors"
                >
                  {t('dash.createRecurring')}
                </button>
                <button
                  onClick={() => dismissSuggestion(s.signature)}
                  title={t('dash.ignore')}
                  className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 rounded-lg transition-colors"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
