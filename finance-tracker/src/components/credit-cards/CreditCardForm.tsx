import { useState } from 'react';
import { Modal } from '../shared/Modal';
import type { CreditCard } from '../../types';
import { AmountInput } from '../shared/AmountInput';
import { t } from '../../i18n';

const PRESET_COLORS = [
  '#6c63ff', '#ef4444', '#f59e0b', '#10b981', '#3b82f6',
  '#8b5cf6', '#ec4899', '#f97316', '#06b6d4', '#6b7280',
];

interface Props {
  card?: CreditCard;
  onSave: (data: Omit<CreditCard, 'id'>) => void;
  onClose: () => void;
}

export function CreditCardForm({ card, onSave, onClose }: Props) {
  const [name, setName] = useState(card?.name ?? '');
  const [color, setColor] = useState(card?.color ?? PRESET_COLORS[0]);
  const [lastFour, setLastFour] = useState(card?.lastFour ?? '');
  const [dueDay, setDueDay] = useState<string>(card?.dueDay?.toString() ?? '');
  const [closingDay, setClosingDay] = useState<string>(card?.closingDay?.toString() ?? '');
  const [creditLimit, setCreditLimit] = useState(card?.creditLimit ?? 0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      color,
      lastFour: lastFour.trim() || undefined,
      dueDay: dueDay ? parseInt(dueDay) : undefined,
      closingDay: closingDay ? parseInt(closingDay) : undefined,
      creditLimit: creditLimit > 0 ? creditLimit : undefined,
    });
    onClose();
  }

  return (
    <Modal title={card ? t('bcard.edit') : t('bcard.new')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcard.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('bcard.namePh')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcard.lastFour')}</label>
          <input
            type="text"
            value={lastFour}
            onChange={(e) => setLastFour(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="1234"
            maxLength={4}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcard.closing')}</label>
            <input
              type="number" min={1} max={31} value={closingDay}
              onChange={(e) => setClosingDay(e.target.value)}
              placeholder={t('bcard.closingPh')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcard.due')}</label>
            <input
              type="number" min={1} max={31} value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              placeholder={t('bcard.duePh')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcard.limitOpt')}</label>
          <AmountInput value={creditLimit} onChange={setCreditLimit} className="w-full" aria-label={t('bcard.limit')} />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('bcard.color')}</label>
          <div className="flex gap-2 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'hover:scale-105'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        {/* Preview */}
        <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <div className="w-10 h-7 rounded-md flex items-center justify-center text-white text-xs font-bold" style={{ backgroundColor: color }}>
            💳
          </div>
          <div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{name || t('bcard.namePreview')}</div>
            {lastFour && <div className="text-xs text-slate-400 dark:text-slate-500">•••• {lastFour}</div>}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {card ? t('common.save') : t('bcard.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
