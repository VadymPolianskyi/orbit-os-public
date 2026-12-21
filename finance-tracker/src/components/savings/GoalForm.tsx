import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import type { SavingGoal } from '../../types';
import { t } from '../../i18n';
import { CURRENCY_SYMBOLS, WALLET_CURRENCIES, type WalletCurrency } from '../../utils/fxRates';

const PRESET_COLORS = [
  '#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444',
  '#06b6d4', '#ec4899', '#f97316',
];

interface Props {
  goal?: SavingGoal;
  onSave: (data: Omit<SavingGoal, 'id'>) => void;
  onClose: () => void;
}

export function GoalForm({ goal, onSave, onClose }: Props) {
  const [name, setName] = useState(goal?.name ?? '');
  const [color, setColor] = useState(goal?.color ?? PRESET_COLORS[0]);
  const [linkedWalletIds, setLinkedWalletIds] = useState<string[]>(goal?.linkedWalletIds ?? []);
  const [currency, setCurrency] = useState<WalletCurrency>(goal?.currency ?? 'BRL');
  const syncedWallets = useInvestmentSavingsStore((s) => s.wallets);

  function toggleWallet(id: string) {
    setLinkedWalletIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      color,
      linkedWalletIds: linkedWalletIds.length > 0 ? linkedWalletIds : undefined,
      currency: currency === 'BRL' ? undefined : currency,
    });
    onClose();
  }

  return (
    <Modal title={goal ? t('savings.editWallet') : t('savings.newWalletTitle')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('savings.nameRequired')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('savings.walletNamePlaceholder')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('savings.currency')}</label>
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden w-fit">
            {WALLET_CURRENCIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  currency === c
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
                }`}
              >
                {CURRENCY_SYMBOLS[c]} {c}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {currency === 'BRL'
              ? t('savings.currencyBRLHint')
              : t('savings.currencyForeignHint', { currency })}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            {t('savings.investmentWalletsOptional')}
          </label>
          {syncedWallets.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5">
              {t('savings.noSyncedWallets')}
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-50 dark:divide-slate-800">
              {syncedWallets.map((w) => (
                <label
                  key={w.id}
                  className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={linkedWalletIds.includes(w.id)}
                    onChange={() => toggleWallet(w.id)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="truncate">{w.name}</span>
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {t('savings.connectionHint')}
          </p>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('savings.color')}</label>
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
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {goal ? t('common.save') : t('savings.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
