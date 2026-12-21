import type { CategoryAssetBreakdown } from '../../selectors/portfolioSelectors';
import { cryptoCategoryColor, cryptoCategoryLabel } from '../../utils/cryptoCategories';
import { NestedDonut } from './NestedDonut';
import { t, type TKey } from '../../i18n';

// Ring labels have to fit on a slice; the legend keeps the full names.
const SHORT: Record<string, TKey> = {
  'Oracles & infrastructure': 'dash.cryptoShort.oracles',
  'Liquid staking & restaking': 'dash.cryptoShort.staking',
  Interoperability: 'dash.cryptoShort.interop',
  Stablecoins: 'dash.cryptoShort.stables',
};

/** Two-ring donut for crypto: category inside (Layer 2, DeFi…), the coins of each category outside. */
export function CryptoCategoryChart({ data }: { data: CategoryAssetBreakdown }) {
  return (
    <NestedDonut
      scale={1.7}
      parents={data.categories.map((c) => ({ key: c.category, label: cryptoCategoryLabel(c.category), short: SHORT[c.category] ? t(SHORT[c.category]) : undefined, color: cryptoCategoryColor(c.category), value: c.value }))}
      children={data.assets.map((a) => ({ parent: a.category, name: a.symbol, value: a.value }))}
    />
  );
}
