import { useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { transferPreview } from '../../selectors/categoryUsageSelectors';
import { t } from '../../i18n';

export interface TransferSource {
  categoryId: string;
  subcategoryId?: string;
  label: string; // "Casa" or "Casa › Aluguel/Financ."
}

interface Props {
  source: TransferSource;
  onClose: () => void;
}

export function TransferModal({ source, onClose }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const entries = useFinancialStore((s) => s.entries);
  const reassignEntries = useFinancialStore((s) => s.reassignCategory);
  const templates = useTemplateStore((s) => s.templates);
  const reassignTemplates = useTemplateStore((s) => s.reassignCategory);
  const plans = useInstallmentStore((s) => s.plans);
  const reassignPlans = useInstallmentStore((s) => s.reassignCategory);

  const [destCategoryId, setDestCategoryId] = useState('');
  const [destSubcategoryId, setDestSubcategoryId] = useState('');
  const [result, setResult] = useState<{ entries: number; templates: number; plans: number } | null>(null);

  const destSubs = subcategories.filter((s) => s.categoryId === destCategoryId);
  const destCategory = categories.find((c) => c.id === destCategoryId);
  const destSubcategory = destSubs.find((s) => s.id === destSubcategoryId);

  const preview = transferPreview(entries, templates, plans, { categoryId: source.categoryId, subcategoryId: source.subcategoryId });
  const totalAffected = preview.entries + preview.templates + preview.installmentPlans;

  const isSameTarget = destCategoryId === source.categoryId && (destSubcategoryId || undefined) === source.subcategoryId;
  const canTransfer = !!destCategoryId && !isSameTarget && !result;

  function handleTransfer() {
    if (!canTransfer) return;
    const from = { categoryId: source.categoryId, subcategoryId: source.subcategoryId };
    const to = { categoryId: destCategoryId, subcategoryId: destSubcategoryId || undefined };
    const entriesMoved = reassignEntries(from, to);
    const templatesMoved = reassignTemplates(from, to);
    const plansMoved = reassignPlans(from, to);
    setResult({ entries: entriesMoved, templates: templatesMoved, plans: plansMoved });
  }

  return (
    <Modal title={t('bcat.transferTitle', { label: source.label })} onClose={onClose} size="sm">
      {result ? (
        <div className="text-center py-2">
          <CheckCircle2 size={36} className="text-emerald-500 mx-auto mb-3" />
          <p className="text-sm text-slate-700 dark:text-slate-200 font-medium mb-1">{t('bcat.done')}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('bcat.entries', { count: result.entries })}
            {result.templates > 0 && `, ${t('bcat.recurring', { count: result.templates })}`}
            {result.plans > 0 && `, ${t('bcat.plans', { count: result.plans })}`}
            {' '}{t('bcat.moved', { count: result.entries + result.templates + result.plans })}{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {destCategory?.icon} {destCategory?.name}{destSubcategory ? ` › ${destSubcategory.name}` : ''}
            </span>
            .
          </p>
          <button
            onClick={onClose}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            {t('bcat.finish')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('bcat.moveAll1')} <span className="font-medium text-slate-700 dark:text-slate-200">{source.label}</span>{' '}
            {t('bcat.moveAll2')}
          </p>

          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
            {totalAffected === 0 ? (
              t('bcat.nothing')
            ) : (
              <>
                {t('bcat.affects')} <span className="font-medium text-slate-700 dark:text-slate-200">{t('bcat.entries', { count: preview.entries })}</span>
                {preview.templates > 0 && <>, <span className="font-medium text-slate-700 dark:text-slate-200">{t('bcat.recurring', { count: preview.templates })}</span></>}
                {preview.installmentPlans > 0 && <>, <span className="font-medium text-slate-700 dark:text-slate-200">{t('bcat.plans', { count: preview.installmentPlans })}</span></>}
              </>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcat.transferTo')}</label>
            <select
              value={destCategoryId}
              onChange={(e) => { setDestCategoryId(e.target.value); setDestSubcategoryId(''); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('bcat.chooseCat')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
              ))}
            </select>
          </div>

          {destCategoryId && destSubs.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcat.subOptional')}</label>
              <select
                value={destSubcategoryId}
                onChange={(e) => setDestSubcategoryId(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{t('bcat.noneSub')}</option>
                {destSubs.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}

          {isSameTarget && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{t('bcat.different')}</p>
          )}

          <div className="flex items-center justify-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-1">
            <span className="truncate">{source.label}</span>
            <ArrowRight size={12} className="flex-shrink-0" />
            <span className="truncate font-medium text-slate-600 dark:text-slate-300">
              {destCategory ? `${destCategory.icon} ${destCategory.name}${destSubcategory ? ` › ${destSubcategory.name}` : ''}` : '?'}
            </span>
          </div>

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
              onClick={handleTransfer}
              disabled={!canTransfer}
              className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {t('bcat.transfer')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
