import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useShoppingStore } from '../../store/shoppingStore';
import type { ShoppingItem, ShoppingPriority } from '../../types';
import { INPUT, LABEL } from './shoppingUi';
import { PriorityPicker } from './PriorityPicker';
import { t } from '../../i18n';

export type ShoppingDraft = Partial<Pick<ShoppingItem, 'name' | 'categoryId' | 'subcategoryId' | 'estimate' | 'priority' | 'note' | 'link'>>;

interface Props {
  item?: ShoppingItem; // edit mode
  initial?: ShoppingDraft; // prefill for a new item (from the quick-add bar)
  onClose: () => void;
}

export function ShoppingItemForm({ item, initial, onClose }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const { addItem, updateItem } = useShoppingStore();
  const src = item ?? initial ?? {};
  const [name, setName] = useState(src.name ?? '');
  const [categoryId, setCategoryId] = useState(src.categoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(src.subcategoryId ?? '');
  const [estimate, setEstimate] = useState(src.estimate ?? 0);
  const [priority, setPriority] = useState<ShoppingPriority>(src.priority ?? 'need');
  const [note, setNote] = useState(src.note ?? '');
  const [link, setLink] = useState(src.link ?? '');
  const subs = subcategories.filter((s) => s.categoryId === categoryId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !categoryId) return;
    const data = {
      name: name.trim(),
      categoryId,
      subcategoryId: subs.some((s) => s.id === subcategoryId) ? subcategoryId : undefined,
      estimate,
      priority,
      note: note.trim() || undefined,
      link: link.trim() || undefined,
    };
    if (item) updateItem(item.id, data);
    else addItem(data);
    onClose();
  }

  return (
    <Modal title={item ? t('bshop.edit') : t('bshop.newTitle')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={LABEL} htmlFor="shop-name">{t('bshop.what')}</label>
          <input id="shop-name" autoFocus className={INPUT} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('bshop.whatPh')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>{t('bshop.estimate')}</label>
            <AmountInput value={estimate} onChange={setEstimate} className="w-full" />
          </div>
          <div>
            <span className={LABEL}>{t('bshop.priority')}</span>
            <PriorityPicker value={priority} onChange={setPriority} compact />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor="shop-cat">{t('bshop.category')}</label>
            <select id="shop-cat" className={INPUT} value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="shop-sub">{t('bshop.subcategory')}</label>
            <select id="shop-sub" className={INPUT} value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} disabled={subs.length === 0}>
              <option value="">{t('bshop.none')}</option>
              {subs.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="shop-note">{t('bshop.note')}</label>
          <input id="shop-note" className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('bshop.notePh')} />
        </div>
        <div>
          <label className={LABEL} htmlFor="shop-link">{t('bshop.link')}</label>
          <input id="shop-link" type="url" className={INPUT} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        </div>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!name.trim() || !categoryId} className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {item ? t('common.save') : t('bshop.addToList')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
