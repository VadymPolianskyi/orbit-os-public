import { usePricedHoldings } from '../../hooks/usePricedHoldings';
import { usePublishPricing } from '../../hooks/usePublishPricing';

/** Keeps the hub's portfolio total live while this app is parked there with no page rendered. */
export function LivePricer() {
  const { holdings, priced } = usePricedHoldings();
  usePublishPricing(holdings, priced);
  return null;
}
