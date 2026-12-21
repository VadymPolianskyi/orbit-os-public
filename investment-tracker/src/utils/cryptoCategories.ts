// i18n-ignore-file — the strings here are stored values (AssetDef.sector, reference tables), never shown
// as is: their names on screen come from instrumentLabel / sectorLabel / cryptoCategoryLabel (dict/a-cats.ts).
import type { AssetDef } from '../types';
import { t, type TKey } from '../i18n';

/**
 * What a coin is *for*, so the Crypto page can show where the money sits —
 * "35% Layer 2, 20% DeFi" says more than 30 tickers. Like the stock sectors in
 * `assetCategories.ts`, an explicit value stored on the asset (`AssetDef.sector`,
 * set in Wallets & Assets) always wins over the table below, and a coin the
 * table doesn't know is "Other" — a prompt to categorise it, not a guess.
 */
export const CRYPTO_CATEGORIES = [
  'Layer 1',
  'Layer 2',
  'DeFi',
  'Liquid staking & restaking',
  'Interoperability',
  'Oracles & infrastructure',
  'AI & data',
  'Gaming & NFT',
  'Meme',
  'Exchange',
  'Stablecoins',
  'Other',
] as const;

export type CryptoCategory = (typeof CRYPTO_CATEGORIES)[number];

export const CRYPTO_CATEGORY_COLORS: Record<CryptoCategory, string> = {
  'Layer 1': '#6366f1',
  'Layer 2': '#0ea5e9',
  DeFi: '#10b981',
  'Liquid staking & restaking': '#14b8a6',
  Interoperability: '#a855f7',
  'Oracles & infrastructure': '#f59e0b',
  'AI & data': '#ec4899',
  'Gaming & NFT': '#f97316',
  Meme: '#eab308',
  Exchange: '#64748b',
  Stablecoins: '#22c55e',
  Other: '#94a3b8',
};

const KNOWN: Record<string, CryptoCategory> = {
  // Layer 1
  BTC: 'Layer 1', ETH: 'Layer 1', ADA: 'Layer 1', ALGO: 'Layer 1', APT: 'Layer 1', AVAX: 'Layer 1', BERA: 'Layer 1',
  BLD: 'Layer 1', FLOW: 'Layer 1', GLMR: 'Layer 1', MINA: 'Layer 1', NEAR: 'Layer 1', OM: 'Layer 1', SUI: 'Layer 1',
  TON: 'Layer 1', XCH: 'Layer 1', XLM: 'Layer 1', XRP: 'Layer 1',
  // Layer 2 / rollups
  ARB: 'Layer 2', OP: 'Layer 2', LINEA: 'Layer 2', MANTA: 'Layer 2', MATIC: 'Layer 2', SCR: 'Layer 2', STRK: 'Layer 2', ZK: 'Layer 2',
  // DeFi
  BETA: 'DeFi', CRV: 'DeFi', DODO: 'DeFi', DRIFT: 'DeFi', ENA: 'DeFi', HFT: 'DeFi', MAV: 'DeFi', NEXO: 'DeFi', OSMO: 'DeFi',
  // Liquid staking & restaking
  EIGEN: 'Liquid staking & restaking', LDO: 'Liquid staking & restaking',
  // Interoperability (hubs / bridges)
  ATOM: 'Interoperability', DOT: 'Interoperability', KSM: 'Interoperability', W: 'Interoperability',
  // Oracles & infrastructure
  ALIGN: 'Oracles & infrastructure', ALT: 'Oracles & infrastructure', CYBER: 'Oracles & infrastructure', FIL: 'Oracles & infrastructure',
  GAL: 'Oracles & infrastructure', LIT: 'Oracles & infrastructure', PYTH: 'Oracles & infrastructure',
  // AI & data
  IO: 'AI & data', PHA: 'AI & data', WLD: 'AI & data',
  // Gaming & NFT
  APE: 'Gaming & NFT', MOCA: 'Gaming & NFT', NOT: 'Gaming & NFT',
  // Meme
  DOGS: 'Meme', GOAT: 'Meme',
  // Exchange tokens
  BNB: 'Exchange', FTT: 'Exchange',
  // Stablecoins (USTC is the de-pegged Terra dollar, but it was issued as one)
  USDT: 'Stablecoins', USDC: 'Stablecoins', 'USDC(BNB)': 'Stablecoins', 'USDC(OP)': 'Stablecoins', DAI: 'Stablecoins',
  BUSD: 'Stablecoins', TUSD: 'Stablecoins', FRAX: 'Stablecoins', USD: 'Stablecoins', USTC: 'Stablecoins',
};

/** The category of a Crypto asset: the user's explicit choice, else the reference table, else "Other". */
export function cryptoCategoryOf(asset: Pick<AssetDef, 'symbol' | 'sector'>): string {
  return asset.sector || KNOWN[asset.symbol] || 'Other';
}

/** Colour for any category label, including a custom one the user typed (falls back to grey). */
export function cryptoCategoryColor(category: string): string {
  return CRYPTO_CATEGORY_COLORS[category as CryptoCategory] ?? CRYPTO_CATEGORY_COLORS.Other;
}

const CATEGORY_KEYS: Record<CryptoCategory, TKey> = {
  'Layer 1': 'cats.crypto.layer1',
  'Layer 2': 'cats.crypto.layer2',
  DeFi: 'cats.crypto.defi',
  'Liquid staking & restaking': 'cats.crypto.liquidStaking',
  Interoperability: 'cats.crypto.interoperability',
  'Oracles & infrastructure': 'cats.crypto.oracles',
  'AI & data': 'cats.crypto.ai',
  'Gaming & NFT': 'cats.crypto.gaming',
  Meme: 'cats.crypto.meme',
  Exchange: 'cats.crypto.exchange',
  Stablecoins: 'cats.crypto.stablecoins',
  Other: 'cats.crypto.other',
};

/**
 * A category's name on screen. Stored values stay English; a category the person typed
 * themselves is their own text and is shown as is.
 */
export function cryptoCategoryLabel(category: string): string {
  const key = CATEGORY_KEYS[category as CryptoCategory];
  return key ? t(key) : category;
}
