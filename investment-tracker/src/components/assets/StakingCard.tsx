import { Coins, Lock, Plus, Pencil } from 'lucide-react';
import { formatUSD, formatQuantity, formatPercent } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import type { StakingPosition } from '../../types';
import type { StakingRewardStats } from '../../selectors/stakingSelectors';
import { t } from '../../i18n';

interface Props {
  symbol: string;
  position?: StakingPosition;
  stats: StakingRewardStats;
  /** Live price, when known — values the staked balance and the reward stream. */
  price?: number;
  walletName?: string;
  onManage: () => void;
  onReceiveReward: () => void;
}

export function StakingCard({ symbol, position, stats, price, walletName, onManage, onReceiveReward }: Props) {
  const isStaked = !!position && position.stakedAmount > 0;

  // Nothing staked and nothing ever received — offer the setup instead of an
  // empty stats grid.
  if (!isStaked && stats.count === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Coins size={15} className="text-slate-400 dark:text-slate-500" />
          <span>{t('assets.staking.notStaked')}</span>
        </div>
        <button
          onClick={onManage}
          className="text-sm text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300 font-medium"
        >
          {t('assets.staking.setUpStaking')}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Coins size={15} className="text-emerald-500" /> {t('assets.staking.title')}
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={onManage}
            className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
          >
            <Pencil size={12} /> {position ? t('assets.staking.manage') : t('assets.staking.setUp')}
          </button>
          {/* Only offered once something is actually staked — a reward with no
              stake behind it is almost always a mis-click. */}
          {isStaked && (
            <button
              onClick={onReceiveReward}
              className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-3 py-1.5 text-xs font-medium hover:bg-emerald-700 transition-colors"
            >
              <Plus size={12} /> {t('assets.staking.receivedReward')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label={t('assets.staking.staked')}
              value={position ? `${formatQuantity(position.stakedAmount)}` : '—'}
              sub={position && price != null ? formatUSD(position.stakedAmount * price) : undefined} />
        <Stat label={t('assets.staking.unlockPeriod')}
              value={position ? (position.unlockDays > 0 ? t('assets.staking.days', { days: position.unlockDays }) : t('assets.staking.none')) : '—'}
              sub={position?.unlockDays ? t('assets.staking.ifUnstaked') : position ? t('assets.staking.liquid') : undefined}
              icon={position && position.unlockDays > 0 ? <Lock size={10} /> : undefined} />
        <Stat label={t('assets.staking.rewardsReceived')}
              value={stats.count > 0 ? formatQuantity(stats.totalQuantity) : '—'}
              sub={stats.count > 0 ? t('assets.staking.atReceipt', { amount: formatUSD(stats.totalUSD) }) : undefined} />
        <Stat label={t('assets.staking.estRate')}
              value={stats.impliedApr != null ? formatPercent(stats.impliedApr * 100) : '—'}
              sub={stats.impliedApr != null ? t('assets.staking.overDays', { days: stats.windowDays ?? 0 }) : t('assets.staking.needsStake')} />
      </div>

      {stats.count > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>{t('assets.staking.payouts', { count: stats.count })}</span>
          <span>{t('assets.staking.avg', { qty: formatQuantity(stats.avgQuantity), symbol })}</span>
          <span>{t('assets.staking.last30', { qty: formatQuantity(stats.last30dQuantity), symbol })}</span>
          {stats.firstDate && <span>{t('assets.staking.first', { date: formatDateShort(stats.firstDate) })}</span>}
          {stats.lastDate && <span>{t('assets.staking.last', { date: formatDateShort(stats.lastDate) })}</span>}
        </div>
      )}

      {(position?.platform || walletName || position?.note) && (
        <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
          {[position?.platform, walletName, position?.note].filter(Boolean).join(' · ')}
        </p>
      )}

      {position && position.stakedAmount === 0 && (
        <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
          {t('assets.staking.nothingStaked')}
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5 flex items-center gap-1">{label}{icon}</p>
      <p className="text-base font-bold text-slate-800 dark:text-slate-100">{value}</p>
      {sub && <p className="text-[11px] text-slate-400 dark:text-slate-500">{sub}</p>}
    </div>
  );
}
