import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useShoppingStore } from '../../store/shoppingStore';
import { exactDescriptionMatch } from '../../selectors/descriptionSuggestions';
import { normalizeName } from '../../utils/normalizeName';
import type { ShoppingPriority } from '../../types';
import { INPUT } from './shoppingUi';
import { PriorityPicker } from './PriorityPicker';
import type { ShoppingDraft } from './ShoppingItemForm';
import { t } from '../../i18n';

interface Props {
  defaultCategoryId?: string;
  onMoreDetails: (draft: ShoppingDraft) => void;
}

/**
 * One-line add: things get remembered in the moment ("acabou o detergente"),
 * so adding has to be a few keystrokes and Enter. The category is guessed
 * from the name — a past list item first, then a past lançamento — until the
 * user picks one by hand.
 */
export function QuickAddBar({ defaultCategoryId, onMoreDetails }: Props) {
  const { categories } = useCategoryStore();
  const entries = useFinancialStore((s) => s.entries);
  const { items, addItem } = useShoppingStore();
  const [name, setName] = useState('');
  const [estimate, setEstimate] = useState(0);
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState<string | undefined>();
  const [priority, setPriority] = useState<ShoppingPriority>('need');
  const touched = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  function guess(value: string) {
    if (touched.current) return;
    const norm = normalizeName(value);
    if (!norm) return;
    const past = [...items].reverse().find((i) => normalizeName(i.name) === norm);
    const hit = past ?? exactDescriptionMatch(entries, value);
    if (hit && categories.some((c) => c.id === hit.categoryId)) {
      setCategoryId(hit.categoryId);
      setSubcategoryId(hit.subcategoryId);
      if (past && estimate === 0) setEstimate(past.actualAmount ?? past.estimate);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !categoryId) return;
    addItem({ name: name.trim(), categoryId, subcategoryId, estimate, priority });
    // Keep category and priority: several things for the same room/trip come in a row.
    setName('');
    setEstimate(0);
    setSubcategoryId(undefined);
    touched.current = false;
    nameRef.current?.focus();
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-sm">
      <input
        ref={nameRef}
        aria-label={t('bshop.item')}
        className={`${INPUT} flex-[2_1_200px] w-auto`}
        placeholder={t('bshop.whatShort')}
        value={name}
        onChange={(e) => { setName(e.target.value); guess(e.target.value); }}
      />
      <div className="flex-[1_1_120px]">
        <AmountInput value={estimate} onChange={setEstimate} placeholder={t('bshop.estimate')} className="w-full" />
      </div>
      <select
        aria-label={t('bshop.categoryShort')}
        className={`${INPUT} flex-[1_1_150px] w-auto`}
        value={categoryId}
        onChange={(e) => { touched.current = true; setCategoryId(e.target.value); setSubcategoryId(undefined); }}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{c.name}</option>
        ))}
      </select>
      <PriorityPicker value={priority} onChange={setPriority} compact />
      <button type="submit" disabled={!name.trim()} className="flex items-center gap-1.5 bg-blue-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
        <Plus size={15} /> {t('bshop.add')}
      </button>
      <button
        type="button"
        onClick={() => onMoreDetails({ name, estimate, categoryId, subcategoryId, priority })}
        className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 px-2"
      >
        {t('bshop.more')}
      </button>
    </form>
  );
}
