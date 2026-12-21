import { useRef, useState } from 'react';
import { Modal } from '../shared/Modal';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { useShoppingStore } from '../../store/shoppingStore';
import { getTodayISO } from '../../utils/dateUtils';
import type { ShoppingItem } from '../../types';
import { EntryPicker, type LinkChoice } from './EntryPicker';
import { t } from '../../i18n';

/** Linking an item that was marked bought without a lançamento (or whose lançamento was deleted). */
export function LinkEntryModal({ item, onClose }: { item: ShoppingItem; onClose: () => void }) {
  const linkEntry = useShoppingStore((s) => s.linkEntry);
  const [choice, setChoice] = useState<LinkChoice>(item.linkedEntryId ? { type: 'entry', id: item.linkedEntryId } : { type: 'none' });
  const [creating, setCreating] = useState(false);
  const savedRef = useRef(false);
  const price = item.actualAmount ?? item.estimate;
  const date = item.boughtDate ?? getTodayISO();

  if (creating) {
    return (
      <QuickExpenseForm
        initial={{ name: item.name, categoryId: item.categoryId, subcategoryId: item.subcategoryId, amount: price, date }}
        onSaved={(id) => { savedRef.current = true; linkEntry([item.id], id); }}
        onClose={() => (savedRef.current ? onClose() : setCreating(false))}
      />
    );
  }

  function confirm() {
    if (choice.type === 'new') return setCreating(true);
    if (choice.type === 'entry') linkEntry([item.id], choice.id);
    onClose();
  }

  return (
    <Modal title={t('bshop.linkTitle', { name: item.name })} onClose={onClose}>
      <div className="space-y-4">
        <EntryPicker item={item} price={price} date={date} value={choice} onChange={setChoice} allowNone={false} />
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={confirm} disabled={choice.type === 'none'} className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {choice.type === 'new' ? t('bshop.continue') : t('bshop.linkBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
