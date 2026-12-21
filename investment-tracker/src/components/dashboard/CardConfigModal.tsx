import { Modal } from '../shared/Modal';
import { useDashboardConfigStore } from '../../store/dashboardConfigStore';
import { isIncluded, sumIncluded, type DashboardCardId } from '../../selectors/dashboardConfig';
import type { AssetHolding } from '../../selectors/portfolioSelectors';
import { ASSET_CLASSES } from '../../types';
import { formatUSD } from '../../utils/formatters';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

interface Props {
  card: DashboardCardId;
  title: string;
  /** One-line description of the default rule, shown under the title. */
  rule: string;
  holdings: AssetHolding[];
  onClose: () => void;
}

export function CardConfigModal({ card, title, rule, holdings, onClose }: Props) {
  const overrides = useDashboardConfigStore((s) => s.overrides);
  const setIncluded = useDashboardConfigStore((s) => s.setIncluded);
  const resetCard = useDashboardConfigStore((s) => s.resetCard);

  const customised = Object.keys(overrides[card] ?? {}).length > 0;
  const sorted = [...holdings].sort((a, b) => b.currentValue - a.currentValue);
  const classes = ASSET_CLASSES.filter((c) => sorted.some((h) => h.assetClass === c));

  function setMany(list: AssetHolding[], include: boolean) {
    for (const h of list) setIncluded(card, h.assetId, h.assetClass, include);
  }

  return (
    <Modal title={t('dash.config.title', { card: title })} onClose={onClose}>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">{rule}</p>
      <div className="flex items-center justify-between mb-4 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t('dash.config.current')}</span>
        <span className="text-base font-bold text-slate-800 dark:text-slate-100">{formatUSD(sumIncluded(holdings, card, overrides))}</span>
      </div>
      <div className="flex gap-3 mb-3 text-xs">
        <button className="text-blue-600 dark:text-blue-400 hover:underline" onClick={() => setMany(holdings, true)}>{t('dash.config.selectAll')}</button>
        <button className="text-blue-600 dark:text-blue-400 hover:underline" onClick={() => setMany(holdings, false)}>{t('dash.config.clearAll')}</button>
        <button
          className="ml-auto text-slate-500 dark:text-slate-400 hover:underline disabled:opacity-40 disabled:no-underline"
          disabled={!customised}
          onClick={() => resetCard(card)}
        >
          {t('dash.config.reset')}
        </button>
      </div>
      <div className="space-y-4">
        {classes.map((cls) => {
          const list = sorted.filter((h) => h.assetClass === cls);
          const onCount = list.filter((h) => isIncluded(h, card, overrides)).length;
          return (
            <div key={cls}>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onCount === list.length}
                  ref={(el) => { if (el) el.indeterminate = onCount > 0 && onCount < list.length; }}
                  onChange={(e) => setMany(list, e.target.checked)}
                />
                {assetClassLabel(cls)} <span className="font-normal text-slate-400">({onCount}/{list.length})</span>
              </label>
              <div className="pl-6 space-y-0.5">
                {list.map((h) => (
                  <label key={h.assetId} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isIncluded(h, card, overrides)}
                      onChange={(e) => setIncluded(card, h.assetId, h.assetClass, e.target.checked)}
                    />
                    <span className="flex-1">{h.symbol}</span>
                    <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">{formatUSD(h.currentValue)}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
