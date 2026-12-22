import { useMemo } from 'react';
import { useTransactionStore } from '../store/transactionStore';
import { useAssetStore } from '../store/assetStore';
import { landPlotValueUSD } from '../utils/land';
import { useCryptoPrices, hasFetchedPrice } from './useCryptoPrices';
import { useFxRates } from './useFxRates';
import { useMetalPrices } from './useMetalPrices';
import { useStockPrices } from './useStockPrices';
import {
  assetHoldings,
  applyLiveFxRates,
  applyLandValuation,
  applyLiveMarketPrices,
  CURRENCY_SYMBOLS,
} from '../selectors/portfolioSelectors';

/** Every holding at live prices: the one valuation the Dashboard and the Advisor share. */
export function usePricedHoldings() {
  const transactions = useTransactionStore((s) => s.transactions);
  const assets = useAssetStore((s) => s.assets);

  const cryptoSymbols = useMemo(
    () => assets.filter((a) => a.assetClass === 'Crypto').map((a) => a.symbol),
    [assets]
  );
  const { prices: livePrices, lastUpdated: cryptoPricedAt } = useCryptoPrices(cryptoSymbols);
  const { rates: fxRates } = useFxRates();
  const { prices: metalPrices } = useMetalPrices(useMemo(() => assets.map((a) => a.symbol), [assets]));
  // Currency symbols are excluded: a cash sweep inside the Stock class is not
  // a ticker, and several currency codes collide with real, unrelated ones
  // (see applyLiveMarketPrices) — so looking them up is both wasted and wrong.
  const stockSymbols = useMemo(
    () => assets.filter((a) => a.assetClass === 'Stock' && !CURRENCY_SYMBOLS.has(a.symbol)).map((a) => a.symbol),
    [assets]
  );
  const { prices: stockPrices } = useStockPrices(stockSymbols, fxRates);

  const holdings = useMemo(() => {
    const base = assetHoldings(transactions, assets);
    const withCrypto = Object.keys(livePrices).length === 0 ? base : base.map((h) => {
      if (h.assetClass !== 'Crypto') return h;
      const live = livePrices[h.symbol];
      if (!live) return h;
      const currentValue = h.quantity * live;
      const gainLoss = currentValue - h.costBasis;
      const gainLossPct = h.costBasis > 0 ? gainLoss / h.costBasis : 0;
      return { ...h, currentPrice: live, currentValue, gainLoss, gainLossPct, hasPriceData: true };
    });
    // Land last: it reprices off the same live BRL rate, so the plot counts
    // toward the portfolio total and allocation instead of sitting at $0.
    return applyLandValuation(
      applyLiveMarketPrices(applyLiveMarketPrices(applyLiveFxRates(withCrypto, fxRates), metalPrices), stockPrices),
      landPlotValueUSD(fxRates)
    );
  }, [transactions, assets, livePrices, fxRates, metalPrices, stockPrices]);

  // Until a real crypto price response arrives, the total is still the
  // cost-based estimate (stablecoins are filled in instantly, so a non-empty
  // `livePrices` isn't enough) — publishing it would overwrite the last real
  // figure the hub has.
  const priced = cryptoPricedAt !== null || !cryptoSymbols.some(hasFetchedPrice);
  return { holdings, fxRates, priced };
}
