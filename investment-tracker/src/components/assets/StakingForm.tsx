import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { useWalletStore } from '../../store/walletStore';
import type { StakingPosition } from '../../types';
import { t } from '../../i18n';

type PositionInput = Omit<StakingPosition, 'id' | 'assetId' | 'updatedAt'>;

interface Props {
  symbol: string;
  /** Existing position when editing; undefined when setting staking up for the first time. */
  position?: StakingPosition;
  /** Coins actually held — staking more than you own is almost always a typo. */
  heldQuantity: number;
  onSave: (data: PositionInput) => void;
  onRemove?: () => void;
  onClose: () => void;
}

export function StakingForm({ symbol, position, heldQuantity, onSave, onRemove, onClose }: Props) {
  const wallets = useWalletStore((s) => s.wallets);
  const [stakedAmount, setStakedAmount] = useState(position?.stakedAmount ?? 0);
  const [unlockDays, setUnlockDays] = useState(position?.unlockDays ?? 0);
  const [platform, setPlatform] = useState(position?.platform ?? '');
  const [walletId, setWalletId] = useState(position?.walletId ?? '');
  const [note, setNote] = useState(position?.note ?? '');

  const overStaked = stakedAmount > heldQuantity + 0.00001;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      stakedAmount,
      unlockDays,
      platform: platform.trim() || undefined,
      walletId: walletId || undefined,
      note: note.trim() || undefined,
    });
    onClose();
  }

  return (
    <Modal title={position ? t('assets.staking.editTitle', { symbol }) : t('assets.staking.setUpTitle', { symbol })} onClose={onClose} size="sm">
      <form onSubmit={submit} className="px-6 py-5 space-y-4 overflow-y-auto">
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {t('assets.staking.amountStaked', { symbol })}
          </label>
          <NumberInput value={stakedAmount} onChange={setStakedAmount} autoFocus />
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {t('assets.staking.heldNote', { qty: heldQuantity.toLocaleString(undefined, { maximumFractionDigits: 8 }), symbol })}
          </p>
          {overStaked && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
              {t('assets.staking.overStaked')}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {t('assets.staking.unlockDays')}
          </label>
          <NumberInput value={unlockDays} onChange={setUnlockDays} />
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {t('assets.staking.unlockHint')}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {t('assets.staking.stakedWith')} <span className="font-normal text-slate-400">{t('assets.optional')}</span>
          </label>
          <input
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            placeholder={t('assets.staking.platformPlaceholder')}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {t('assets.staking.wallet')} <span className="font-normal text-slate-400">{t('assets.optional')}</span>
          </label>
          <select
            value={walletId}
            onChange={(e) => setWalletId(e.target.value)}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
          >
            <option value="">—</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            {t('assets.staking.note')} <span className="font-normal text-slate-400">{t('assets.optional')}</span>
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          {position && onRemove ? (
            <button
              type="button"
              onClick={() => {
                if (!confirm(t('assets.staking.confirmStop', { symbol }))) return;
                onRemove();
                onClose();
              }}
              className="text-sm text-red-600 dark:text-red-400 hover:underline"
            >
              {t('assets.staking.stop')}
            </button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-4 py-2 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700"
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
