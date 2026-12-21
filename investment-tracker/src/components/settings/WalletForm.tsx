import { useState } from 'react';
import { Modal } from '../shared/Modal';
import type { Currency, Wallet } from '../../types';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import { walletCurrency } from '../transactions/formCurrency';
import { t } from '../../i18n';

interface Props {
  wallet?: Wallet;
  /**
   * Caixinha mode: the same name dialog for a labelled pot inside a wallet —
   * no currency, since it takes the wallet's. `initialName` pre-fills a rename.
   */
  caixinhaOf?: Wallet;
  initialName?: string;
  onSave: (name: string, defaultCurrency: Currency | undefined) => void;
  onClose: () => void;
}

const CURRENCIES: Currency[] = ['USD', 'BRL', 'EUR', 'CHF', 'UAH'];

export function WalletForm({ wallet, caixinhaOf, initialName, onSave, onClose }: Props) {
  const [name, setName] = useState(initialName ?? wallet?.name ?? '');
  const [defaultCurrency, setDefaultCurrency] = useState<Currency | ''>(wallet?.defaultCurrency ?? '');
  const { transactions } = useTransactionStore();
  const { assets } = useAssetStore();
  // What the transaction form uses while nothing is set (read from history).
  const inferred = wallet ? walletCurrency({ ...wallet, defaultCurrency: undefined }, transactions, assets)?.currency : undefined;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim(), defaultCurrency || undefined);
    onClose();
  }

  const title = caixinhaOf
    ? t(initialName ? 'walletForm.renameCaixinha' : 'walletForm.newCaixinha', { wallet: caixinhaOf.name })
    : wallet ? t('walletForm.edit') : t('walletForm.new');

  return (
    <Modal title={title} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('walletForm.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={caixinhaOf ? t('walletForm.caixinhaPlaceholder') : t('walletForm.walletPlaceholder')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </div>
        {caixinhaOf ? (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {t('walletForm.caixinhaHint', { wallet: caixinhaOf.name })}
          </p>
        ) : (
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('walletForm.defaultCurrency')}</label>
          <select
            value={defaultCurrency}
            onChange={(e) => setDefaultCurrency(e.target.value as Currency | '')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="">{inferred ? t('walletForm.notSetInferred', { currency: inferred }) : t('walletForm.notSet')}</option>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {t('walletForm.currencyHint')}
          </p>
        </div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="flex-1 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {wallet || initialName ? t('common.save') : t('walletForm.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
