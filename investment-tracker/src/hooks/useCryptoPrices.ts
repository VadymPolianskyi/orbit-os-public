import { useState, useEffect, useCallback, useRef } from 'react';
import { readCachedPriceMap, writeCachedPrices } from '../utils/priceCache';

// CoinGecko IDs for supported symbols. Missing = price shown as null.
// Exported so the history rebuild (src/utils/priceHistoryFeeds.ts) resolves
// symbols the exact same way the live feed does.
export const COINGECKO: Record<string, string> = {
  ADA:    'cardano',
  ALGO:   'algorand',
  ALIGN:  'aligned', // Aligned Layer — CoinGecko's id is 'aligned', not 'aligned-layer'
  ALT:    'altlayer',
  APE:    'apecoin',
  APT:    'aptos',
  ARB:    'arbitrum',
  ATOM:   'cosmos',
  AVAX:   'avalanche-2',
  BERA:   'berachain-bera',
  BETA:   'beta-finance',
  BLD:    'agoric',
  BNB:    'binancecoin',
  BTC:    'bitcoin',
  CRV:    'curve-dao-token',
  CYBER:  'cyberconnect',
  DODO:   'dodo',
  DOGS:   'dogs-2', // TON's DOGS. CoinGecko's plain 'dogs' is an unrelated coin ($44.68 vs $0.00003 on 2026-11-05)
  DOT:    'polkadot',
  DRIFT:  'drift-protocol',
  EIGEN:  'eigenlayer',
  ENA:    'ethena',
  ETH:    'ethereum',
  FIL:    'filecoin',
  FLOW:   'flow',
  FTT:    'ftx-token',
  GAL:    'project-galaxy',
  GLMR:   'moonbeam',
  GOAT:   'goatseus-maximus',
  GRAM:   'gram',
  HFT:    'hashflow',
  IO:     'io',
  KSM:    'kusama',
  LINEA:  'linea',
  LDO:    'lido-dao',
  LIT:    'litentry',
  MANTA:  'manta-network',
  MATIC:  'matic-network',
  MAV:    'maverick-protocol',
  MINA:   'mina-protocol',
  MOCA:   'moca-network',
  NEAR:   'near',
  NEXO:   'nexo',
  NOT:    'notcoin',
  OM:     'mantra-dao',
  OP:     'optimism',
  OSMO:   'osmosis',
  PHA:    'pha', // CoinGecko renamed this from 'phala-network'; the old id returns no price
  PYTH:   'pyth-network',
  SCR:    'scroll',
  STRK:   'starknet',
  SUI:    'sui',
  TON:    'the-open-network',
  W:      'wormhole',
  WLD:    'worldcoin-wld',
  XCH:    'chia',
  XLM:    'stellar',
  XRP:    'ripple',
  USTC:   'terrausd',
  ZK:     'zksync',
};

// Always $1 — no CoinGecko fetch needed. Exported so anything that needs to
// recognize "this Crypto asset is a stablecoin" (e.g. TransactionForm's
// settle-in-stablecoin picker) shares this one list instead of drifting.
export const STABLECOINS = new Set(['USDT', 'USDC', 'USDC(BNB)', 'USDC(OP)', 'DAI', 'BUSD', 'TUSD', 'FRAX', 'USD']);

/** True when a symbol's price comes from CoinGecko (i.e. isn't a $1 constant or unsupported). */
export const hasFetchedPrice = (symbol: string): boolean => !STABLECOINS.has(symbol) && symbol in COINGECKO;

export type CryptoPriceMap = Record<string, number | null>;

export interface CryptoPricesResult {
  prices: CryptoPriceMap;
  // Symbols whose most recent fetch attempt didn't return a price (rate
  // limit, network error, or missing from the response). `prices` still
  // holds the last successfully-fetched value for these — see below.
  staleSymbols: Set<string>;
  loading: boolean;
  lastUpdated: Date | null;
  error: string | null;
  refresh: () => void;
}

const REFRESH_MS = 60_000;

export function useCryptoPrices(symbols: string[]): CryptoPricesResult {
  // Seeded from the persisted cache (see priceCache.ts) so a reload paints
  // real numbers immediately instead of "—" until CoinGecko answers — and
  // still shows something when it doesn't answer at all. Cached values start
  // marked stale: real prices, just not confirmed this session yet.
  const [prices, setPrices] = useState<CryptoPriceMap>(() => readCachedPriceMap('crypto'));
  const [staleSymbols, setStaleSymbols] = useState<Set<string>>(() => new Set(Object.keys(readCachedPriceMap('crypto'))));
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Stable dependency: sorted, deduped symbol list
  const symbolsKey = [...new Set(symbols)].sort().join(',');

  // See useStockPrices for why this is a generation token rather than a
  // plain `cancelled` boolean: `refresh()` can start a second cycle while
  // the interval-driven one is still in flight.
  const genRef = useRef(0);

  const fetchPrices = useCallback(async () => {
    if (!symbolsKey) return;
    const myGen = ++genRef.current;
    const uniqueSymbols = symbolsKey.split(',');

    // Resolve each symbol to either a stablecoin constant or a CoinGecko id
    const stables: CryptoPriceMap = {};
    const fetchSymbols: string[] = [];

    for (const sym of uniqueSymbols) {
      if (STABLECOINS.has(sym)) {
        stables[sym] = 1;
      } else if (COINGECKO[sym]) {
        fetchSymbols.push(sym);
      }
    }

    // Apply stablecoins immediately so they're never null
    if (Object.keys(stables).length > 0) {
      setPrices((prev) => ({ ...prev, ...stables }));
      writeCachedPrices('crypto', stables as Record<string, number>);
    }

    if (fetchSymbols.length === 0) return;

    const ids = [...new Set(fetchSymbols.map((s) => COINGECKO[s]))].join(',');

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`,
        { signal: AbortSignal.timeout(10_000) }
      );
      if (genRef.current !== myGen) return;
      if (res.status === 429) {
        setError('rate-limited');
        setStaleSymbols((prev) => new Set([...prev, ...fetchSymbols]));
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: Record<string, { usd: number }> = await res.json();
      if (genRef.current !== myGen) return;

      // Don't overwrite a previously-fetched good price with null — a
      // symbol missing from this response (or the whole request failing,
      // see the catch below) used to wipe the cell back to "—" even when a
      // perfectly good price was already on screen. Mark it stale instead.
      const failed: string[] = [];
      const fetched: Record<string, number> = {};
      for (const sym of fetchSymbols) {
        const price = data[COINGECKO[sym]]?.usd;
        if (typeof price === 'number') fetched[sym] = price;
        else failed.push(sym);
      }
      setPrices((prev) => ({ ...prev, ...fetched }));
      writeCachedPrices('crypto', fetched);
      setStaleSymbols((prev) => {
        const next = new Set(prev);
        for (const sym of fetchSymbols) {
          if (failed.includes(sym)) next.add(sym);
          else next.delete(sym);
        }
        return next;
      });
      setLastUpdated(new Date());
    } catch (e) {
      if (genRef.current !== myGen) return;
      setStaleSymbols((prev) => new Set([...prev, ...fetchSymbols]));
      if (e instanceof Error && e.name !== 'AbortError') {
        setError(e.message);
        console.warn('[CryptoPrices] fetch failed', e);
      }
    } finally {
      if (genRef.current === myGen) setLoading(false);
    }
  }, [symbolsKey]);

  useEffect(() => {
    if (!symbolsKey) return;
    // See useStockPrices for why this is deferred to a microtask instead of
    // called directly — `fetchPrices` doubles as the externally-callable
    // `refresh()`, which trips `react-hooks/set-state-in-effect` when called
    // straight from the effect body.
    queueMicrotask(fetchPrices);
    const interval = setInterval(fetchPrices, REFRESH_MS);
    return () => clearInterval(interval);
  }, [symbolsKey, fetchPrices]);

  return { prices, staleSymbols, loading, lastUpdated, error, refresh: fetchPrices };
}
