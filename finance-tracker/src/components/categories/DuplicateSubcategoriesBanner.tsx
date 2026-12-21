import { useState } from 'react';
import { AlertTriangle, Merge } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { duplicateSubcategoryGroups, type DuplicateSubcategoryGroup } from '../../selectors/categoryUsageSelectors';
import { t } from '../../i18n';

/**
 * Surfaces subcategories that live under more than one category at once — a
 * subcategory naturally belongs to exactly one category, so this always
 * means a data bug (most often a subcategory that got mis-parented onto the
 * wrong category and never merged back — see "Aluguel/Financ." showing up
 * under an unrelated category's picker). Computed live from current data on
 * every render — no reload needed to see it appear or disappear — and the
 * merge action below uses the same reassignCategory machinery TransferModal
 * already relies on, so lançamentos/recorrentes/parcelamentos referencing a
 * dropped duplicate are moved over before that row is deleted, never orphaned.
 */
export function DuplicateSubcategoriesBanner() {
  const { categories, subcategories, deleteSubcategory } = useCategoryStore();
  const reassignEntries = useFinancialStore((s) => s.reassignCategory);
  const reassignTemplates = useTemplateStore((s) => s.reassignCategory);
  const reassignPlans = useInstallmentStore((s) => s.reassignCategory);
  const [choice, setChoice] = useState<Record<string, string>>({});

  const groups = duplicateSubcategoryGroups(subcategories);
  if (groups.length === 0) return null;

  function categoryName(id: string): string {
    return categories.find((c) => c.id === id)?.name ?? t('bcat.unknown');
  }

  function merge(group: DuplicateSubcategoryGroup) {
    const targetId = choice[group.name] ?? group.rows[0].id;
    const target = group.rows.find((r) => r.id === targetId);
    if (!target) return;
    for (const row of group.rows) {
      if (row.id === target.id) continue;
      const from = { categoryId: row.categoryId, subcategoryId: row.id };
      const to = { categoryId: target.categoryId, subcategoryId: target.id };
      reassignEntries(from, to);
      reassignTemplates(from, to);
      reassignPlans(from, to);
      deleteSubcategory(row.id);
    }
    setChoice((prev) => {
      const next = { ...prev };
      delete next[group.name];
      return next;
    });
  }

  return (
    <div className="bg-amber-50 dark:bg-amber-400/10 border border-amber-200 dark:border-amber-400/20 rounded-2xl p-4 mb-5">
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-400 mb-1">
            {t('bcat.dups', { count: groups.length })}
          </h3>
          <p className="text-xs text-amber-600 dark:text-amber-400/80 mb-3">
            {t('bcat.dupsHint')}
          </p>
          <div className="space-y-3">
            {groups.map((group) => {
              const selected = choice[group.name] ?? group.rows[0].id;
              return (
                <div
                  key={group.name}
                  className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-amber-100 dark:border-amber-400/20"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{group.name}</span>
                    <button
                      onClick={() => merge(group)}
                      className="flex items-center gap-1.5 text-xs font-medium bg-amber-500 text-white px-2.5 py-1 rounded-lg hover:bg-amber-600 transition-colors flex-shrink-0"
                    >
                      <Merge size={12} />
                      {t('bcat.merge')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.rows.map((row) => (
                      <label
                        key={row.id}
                        className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border cursor-pointer transition-colors ${
                          selected === row.id
                            ? 'border-amber-400 bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 hover:dark:border-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`dup-${group.name}`}
                          checked={selected === row.id}
                          onChange={() => setChoice((prev) => ({ ...prev, [group.name]: row.id }))}
                          className="sr-only"
                        />
                        {t('bcat.keepIn', { name: categoryName(row.categoryId) })}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
