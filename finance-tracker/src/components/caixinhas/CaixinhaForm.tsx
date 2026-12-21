import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import type { Caixinha } from '../../types';
import { defaultCaixinhaName } from '../../selectors/caixinhaSelectors';
import { t } from '../../i18n';

const COLORS = ['#8b5cf6', '#009ee3', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'];
const INPUT =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500';

interface Props {
  caixinha?: Caixinha;
  initial?: Partial<Pick<Caixinha, 'cardId' | 'color'>>;
  onClose: () => void;
  onSaved?: (id: string) => void;
}

/** Create or edit a caixinha: which card's faturas it pays, a name, an optional goal. */
export function CaixinhaForm({ caixinha, initial, onClose, onSaved }: Props) {
  const { addCaixinha, updateCaixinha } = useCaixinhaStore();
  const cards = useCreditCardStore((s) => s.cards);
  const firstCard = cards.find((c) => c.id === 'card-nubank') ?? cards[0];
  const [cardId, setCardId] = useState(caixinha?.cardId ?? initial?.cardId ?? firstCard?.id ?? '');
  const card = cards.find((c) => c.id === cardId);
  const [nameTyped, setNameTyped] = useState<string | null>(caixinha?.name ?? null);
  const name = nameTyped ?? defaultCaixinhaName(card);
  const [target, setTarget] = useState(caixinha?.targetAmount ?? 0);
  const [color, setColor] = useState(caixinha?.color ?? initial?.color ?? card?.color ?? COLORS[0]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const data = { name: name.trim(), color, cardId: cardId || undefined, targetAmount: target > 0 ? target : undefined };
    if (caixinha) {
      updateCaixinha(caixinha.id, data);
      onSaved?.(caixinha.id);
    } else {
      // Not `onSaved?.(addCaixinha(data))`: an optional call skips its argument
      // too, so without an onSaved the caixinha was never created.
      const id = addCaixinha(data);
      onSaved?.(id);
    }
    onClose();
  }

  return (
    <Modal title={caixinha ? t('caixinha.formEdit') : t('caixinha.formNew')} onClose={onClose} size="sm">
      <form onSubmit={save} className="space-y-4">
        {!caixinha && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('caixinha.formIntro')}
          </p>
        )}
        {cards.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.formCard')}</label>
            <select
              value={cardId}
              onChange={(e) => { setCardId(e.target.value); const c = cards.find((x) => x.id === e.target.value); if (c && !caixinha) setColor(c.color); }}
              className={INPUT}
            >
              <option value="">{t('caixinha.formNoCard')}</option>
              {cards.map((c) => <option key={c.id} value={c.id}>💳 {c.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.formName')}</label>
          <input value={name} onChange={(e) => setNameTyped(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.formGoal')}</label>
          <AmountInput value={target} onChange={setTarget} className="w-full" />
        </div>
        <div>
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.formColor')}</span>
          <div className="flex gap-2">
            {[...new Set([...(card ? [card.color] : []), ...COLORS])].map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} aria-label={t('caixinha.formColorAria', { color: c })}
                className={`w-7 h-7 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-slate-900 ${color === c ? 'ring-2 ring-slate-400' : ''}`}
                style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!name.trim()} className="flex-1 bg-sky-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-sky-700 disabled:opacity-50">
            {caixinha ? t('common.save') : t('caixinha.formCreate')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
