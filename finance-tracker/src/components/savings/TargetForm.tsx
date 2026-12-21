import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { t } from '../../i18n';
import type { SavingGoal, SavingsTarget } from '../../types';

const PRESET_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#f97316'];

interface Props {
  target?: SavingsTarget;
  /** Savings wallets available to fund the goal (the Poupança grid's columns). */
  wallets: SavingGoal[];
  onSave: (data: Omit<SavingsTarget, 'id'>) => void;
  onClose: () => void;
}

export function TargetForm({ target, wallets, onSave, onClose }: Props) {
  const [name, setName] = useState(target?.name ?? '');
  const [color, setColor] = useState(target?.color ?? PRESET_COLORS[0]);
  const [targetAmount, setTargetAmount] = useState(target?.targetAmount ?? 0);
  const [walletIds, setWalletIds] = useState<string[]>(target?.walletIds ?? []);

  function toggleWallet(id: string) {
    setWalletIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || targetAmount <= 0) return;
    onSave({ name: name.trim(), color, targetAmount, walletIds });
    onClose();
  }

  return (
    <Modal title={target ? t('savings.editGoal') : t('savings.newGoal')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('savings.nameRequired')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('savings.goalNamePlaceholder')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('savings.targetAmountLabel')}</label>
          <AmountInput value={targetAmount} onChange={setTargetAmount} className="w-full" placeholder="R$ 50.000,00" /> {/* i18n-ignore */}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            {t('savings.walletsCountingForGoal')}
          </label>
          {wallets.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5">
              {t('savings.createWalletFirst')}
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-50 dark:divide-slate-800">
              {wallets.map((w) => (
                <label
                  key={w.id}
                  className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={walletIds.includes(w.id)}
                    onChange={() => toggleWallet(w.id)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: w.color }} />
                  <span className="truncate">{w.name}</span>
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {t('savings.severalWalletsHint')}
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
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || targetAmount <= 0}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {target ? t('common.save') : t('savings.createGoal')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
