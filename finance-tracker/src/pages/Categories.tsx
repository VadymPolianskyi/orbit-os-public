import { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight, Check, X, ArrowRightLeft } from 'lucide-react';
import { useCategoryStore } from '../store/categoryStore';
import { useFinancialStore } from '../store/financialStore';
import { useTemplateStore } from '../store/templateStore';
import { useInstallmentStore } from '../store/installmentStore';
import { CategoryForm } from '../components/categories/CategoryForm';
import { TransferModal, type TransferSource } from '../components/categories/TransferModal';
import { CategoryEntriesModal, type EntriesTarget } from '../components/categories/CategoryEntriesModal';
import { DuplicateSubcategoriesBanner } from '../components/categories/DuplicateSubcategoriesBanner';
import { EmptyState } from '../components/shared/EmptyState';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { FloatingActions } from '../components/shared/FloatingActions';
import { categoryUsageCounts, transferPreview } from '../selectors/categoryUsageSelectors';
import { formatBRL } from '../utils/formatters';
import { getCurrentYearMonth } from '../utils/dateUtils';
import type { Category, Subcategory } from '../types';
import { t } from '../i18n';

export function Categories() {
  const { categories, subcategories, addCategory, updateCategory, deleteCategory, addSubcategory, updateSubcategory, deleteSubcategory } = useCategoryStore();
  const { getEntriesForYear } = useFinancialStore();
  const allEntries = useFinancialStore((s) => s.entries);
  const allTemplates = useTemplateStore((s) => s.templates);
  const allPlans = useInstallmentStore((s) => s.plans);
  const { year } = getCurrentYearMonth();

  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | undefined>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [newSubName, setNewSubName] = useState<Record<string, string>>({});
  // subcategory inline editing: subId → current edit value
  const [editingSub, setEditingSub] = useState<Record<string, string>>({});
  const [transferSource, setTransferSource] = useState<TransferSource | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: 'category'; category: Category } | { kind: 'subcategory'; subcategory: Subcategory } | null
  >(null);
  const [entriesTarget, setEntriesTarget] = useState<EntriesTarget | null>(null);

  const yearEntries = getEntriesForYear(year);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function getCategoryTotal(catId: string): number {
    return yearEntries.filter((e) => e.categoryId === catId).reduce((s, e) => s + e.plannedAmount, 0);
  }

  function handleAddSub(catId: string) {
    const name = newSubName[catId]?.trim();
    if (!name) return;
    addSubcategory({ categoryId: catId, name });
    setNewSubName((prev) => ({ ...prev, [catId]: '' }));
  }

  function startEditSub(subId: string, currentName: string) {
    setEditingSub((prev) => ({ ...prev, [subId]: currentName }));
  }

  function cancelEditSub(subId: string) {
    setEditingSub((prev) => { const n = { ...prev }; delete n[subId]; return n; });
  }

  function commitEditSub(subId: string) {
    const name = editingSub[subId]?.trim();
    if (name) updateSubcategory(subId, { name });
    cancelEditSub(subId);
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bcat.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('bcat.subtitle')}</p>
        </div>
        <button
          onClick={() => { setEditingCategory(undefined); setShowCategoryForm(true); }}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          <Plus size={15} />
          {t('bcat.new')}
        </button>
      </div>

      <DuplicateSubcategoriesBanner />

      {categories.length === 0 ? (
        <EmptyState icon="🏷️" title={t('bcat.none')} description={t('bcat.noneDesc')} />
      ) : (
        <div className="space-y-2">
          {categories.map((cat) => {
            const subs = subcategories.filter((s) => s.categoryId === cat.id);
            const isOpen = expanded.has(cat.id);
            const total = getCategoryTotal(cat.id);
            const usage = categoryUsageCounts(allEntries, { categoryId: cat.id });
            const preview = transferPreview(allEntries, allTemplates, allPlans, { categoryId: cat.id });
            const inUse = preview.entries + preview.templates + preview.installmentPlans > 0;

            return (
              <div key={cat.id} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="flex items-center gap-2 sm:gap-3 px-2 sm:px-5 py-3 sm:py-4">
                  <button onClick={() => toggleExpand(cat.id)} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300">
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-base flex-shrink-0"
                    style={{ backgroundColor: cat.color + '20' }}
                  >
                    {cat.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div>
                      <span
                        onClick={() => setEntriesTarget({ categoryId: cat.id, label: cat.name })}
                        title={t('bcat.seeEntries')}
                        className="mr-2 font-medium text-slate-800 dark:text-slate-100 cursor-pointer hover:underline decoration-dotted"
                      >
                        {cat.name}
                      </span>
                      {subs.length > 0 && (
                        <span className="text-xs text-slate-400 dark:text-slate-500 inline-block">{t('bcat.subs', { count: subs.length })}</span>
                      )}
                    </div>
                    {(usage.planned > 0 || usage.avulso > 0) && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        {t('bcat.planned', { count: usage.planned })} · {t('bcat.avulso', { count: usage.avulso })}
                      </p>
                    )}
                  </div>
                  {total > 0 && (
                    <span className="hidden sm:inline text-sm text-slate-500 dark:text-slate-400 mr-2">{t('bcat.inYear', { amount: formatBRL(total), year })}</span>
                  )}
                  <div className="flex sm:gap-1">
                    <button
                      onClick={() => setTransferSource({ categoryId: cat.id, label: cat.name })}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 hover:bg-emerald-50 hover:dark:bg-emerald-400/10 rounded-lg transition-colors"
                      title={t('bcat.transfer')}
                    >
                      <ArrowRightLeft size={14} />
                    </button>
                    <button
                      onClick={() => { setEditingCategory(cat); setShowCategoryForm(true); }}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
                      title={t('common.edit')}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => { if (!inUse) setPendingDelete({ kind: 'category', category: cat }); }}
                      disabled={inUse}
                      className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded-lg transition-colors disabled:opacity-30 disabled:hover:text-slate-400 disabled:hover:dark:text-slate-500 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                      title={inUse ? t('bcat.cantDelete') : t('common.delete')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 px-5 py-3 space-y-1">
                    {subs.map((sub) => {
                      const isEditing = sub.id in editingSub;
                      const subUsage = categoryUsageCounts(allEntries, { categoryId: cat.id, subcategoryId: sub.id });
                      const subPreview = transferPreview(allEntries, allTemplates, allPlans, { categoryId: cat.id, subcategoryId: sub.id });
                      const subInUse = subPreview.entries + subPreview.templates + subPreview.installmentPlans > 0;
                      return (
                        <div key={sub.id} className="flex items-center gap-2 text-sm py-1 group">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />

                          {isEditing ? (
                            <>
                              <input
                                autoFocus
                                type="text"
                                value={editingSub[sub.id]}
                                onChange={(e) => setEditingSub((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEditSub(sub.id);
                                  if (e.key === 'Escape') cancelEditSub(sub.id);
                                }}
                                className="flex-1 border border-blue-300 dark:border-blue-600 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-900"
                              />
                              <button
                                onClick={() => commitEditSub(sub.id)}
                                className="p-1 text-emerald-500 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-400 transition-colors"
                                title={t('common.save')}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                onClick={() => cancelEditSub(sub.id)}
                                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 transition-colors"
                                title={t('common.cancel')}
                              >
                                <X size={13} />
                              </button>
                            </>
                          ) : (
                            <>
                              <span
                                onClick={() => setEntriesTarget({ categoryId: cat.id, subcategoryId: sub.id, label: `${cat.name} › ${sub.name}` })}
                                title={t('bcat.seeEntries')}
                                className="flex-1 text-slate-700 dark:text-slate-200 cursor-pointer hover:underline decoration-dotted truncate"
                              >
                                {sub.name}
                              </span>
                              {(subUsage.planned > 0 || subUsage.avulso > 0) && (
                                <span
                                  className="text-[10px] text-slate-400 dark:text-slate-500 mr-1 flex-shrink-0"
                                  title={`${t('bcat.planned', { count: subUsage.planned })} · ${t('bcat.avulso', { count: subUsage.avulso })}`}
                                >
                                  {t('bcat.short', { planned: subUsage.planned, avulso: subUsage.avulso })}
                                </span>
                              )}
                              <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={() => setTransferSource({ categoryId: cat.id, subcategoryId: sub.id, label: `${cat.name} › ${sub.name}` })}
                                  className="p-1 text-slate-300 dark:text-slate-600 hover:text-emerald-500 hover:dark:text-emerald-400 transition-colors"
                                  title={t('bcat.transfer')}
                                >
                                  <ArrowRightLeft size={12} />
                                </button>
                                <button
                                  onClick={() => startEditSub(sub.id, sub.name)}
                                  className="p-1 text-slate-300 dark:text-slate-600 hover:text-blue-500 hover:dark:text-blue-400 transition-colors"
                                  title={t('common.edit')}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  onClick={() => { if (!subInUse) setPendingDelete({ kind: 'subcategory', subcategory: sub }); }}
                                  disabled={subInUse}
                                  className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-500 hover:dark:text-red-400 transition-colors disabled:opacity-30 disabled:hover:text-slate-300 disabled:hover:dark:text-slate-600 disabled:cursor-not-allowed"
                                  title={subInUse ? t('bcat.cantDeleteSub') : t('common.delete')}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    <div className="flex gap-2 pt-2">
                      <input
                        type="text"
                        placeholder={t('bcat.newSubPh')}
                        value={newSubName[cat.id] ?? ''}
                        onChange={(e) => setNewSubName((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSub(cat.id); } }}
                        className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800"
                      />
                      <button
                        onClick={() => handleAddSub(cat.id)}
                        disabled={!newSubName[cat.id]?.trim()}
                        className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium hover:bg-slate-200 disabled:opacity-50 transition-colors"
                      >
                        {t('bcat.add')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showCategoryForm && (
        <CategoryForm
          category={editingCategory}
          onSave={(data) => {
            if (editingCategory) updateCategory(editingCategory.id, data);
            else addCategory(data);
          }}
          onClose={() => { setShowCategoryForm(false); setEditingCategory(undefined); }}
        />
      )}

      {transferSource && (
        <TransferModal source={transferSource} onClose={() => setTransferSource(null)} />
      )}

      {entriesTarget && (
        <CategoryEntriesModal target={entriesTarget} onClose={() => setEntriesTarget(null)} />
      )}

      {/* Only reachable for unused categories/subcategories (the buttons are disabled
          otherwise), so the only things lost are the category and its subcategories. */}
      {pendingDelete?.kind === 'category' && (() => {
        const { category } = pendingDelete;
        const subCount = subcategories.filter((s) => s.categoryId === category.id).length;
        return (
          <ConfirmDialog
            title={t('bcat.delTitle')}
            message={
              <p>
                {t('bcat.delCat1')} <strong>{category.icon} {category.name}</strong>{' '}
                {subCount > 0 ? t('bcat.delCatSubs', { count: subCount }) : t('bcat.delCatOnly')}.
                {' '}{t('bcat.cannotUndo')}
              </p>
            }
            onConfirm={() => { deleteCategory(category.id); setPendingDelete(null); }}
            onCancel={() => setPendingDelete(null)}
          />
        );
      })()}

      {pendingDelete?.kind === 'subcategory' && (
        <ConfirmDialog
          title={t('bcat.delSubTitle')}
          message={
            <p>
              {t('bcat.delSub1')} <strong>{pendingDelete.subcategory.name}</strong> {t('bcat.delSub2')}
            </p>
          }
          onConfirm={() => { deleteSubcategory(pendingDelete.subcategory.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      <FloatingActions
        actions={[{ label: t('bcat.new'), icon: <Plus size={15} />, primary: true, onClick: () => { setEditingCategory(undefined); setShowCategoryForm(true); } }]}
      />

    </div>
  );
}
