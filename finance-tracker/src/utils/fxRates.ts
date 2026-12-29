/**
 * Live exchange rates, expressed as **reais per 1 unit of the foreign
 * currency** — the direction this app always needs, since everything it
 * reports is ultimately in BRL.
 *
 * Free, keyless endpoint (the same one `SalaryModal` has always used for the
 * salary→USD conversion). Rates are cached in localStorage so a page that
 * opens offline still has a number to work with, and so every caller shares
 * one fetch instead of each hitting the network on mount.
 */

const ENDPOINT = 'https://open.er-api.com/v6/latest/USD';
const CACHE_KEY = 'finance-fx-rate-cache';
/** Rates older than this are refetched; FX moves slowly enough that hours is fine. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type ForeignCurrency = 'USD' | 'EUR' | 'GBP' | 'UAH';
export const FOREIGN_CURRENCIES: ForeignCurrency[] = ['USD', 'EUR', 'GBP', 'UAH'];

/** Every currency a savings wallet can be held in. BRL is the app's own unit. */
export type WalletCurrency = 'BRL' | ForeignCurrency;
export const WALLET_CURRENCIES: WalletCurrency[] = ['BRL', ...FOREIGN_CURRENCIES];

export const CURRENCY_SYMBOLS: Record<WalletCurrency, string> = {
  BRL: 'R$',
  USD: 'US$',
  EUR: '€',
  GBP: '£',
  UAH: '₴',
};

/** Reais per 1 unit, keyed by currency. BRL is always exactly 1. */
export type RatesToBRL = Record<string, number>;

export interface CachedRates {
  rates: RatesToBRL;
  fetchedAt: string; // ISO
}

export function readCachedRates(): CachedRates | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedRates;
    if (!parsed?.rates || typeof parsed.rates.USD !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isStale(cached: CachedRates | null): boolean {
  if (!cached) return true;
  // Saved before the hryvnia was supported: fetch again instead of waiting hours for its rate.
  if (typeof cached.rates.UAH !== 'number') return true;
  const age = Date.now() - new Date(cached.fetchedAt).getTime();
  return !Number.isFinite(age) || age > MAX_AGE_MS;
}

/**
 * The endpoint quotes everything against USD, so BRL-per-EUR is derived as
 * (BRL per USD) / (EUR per USD). Throws on a bad response rather than
 * returning a half-filled map — a silently wrong rate is worse than no rate,
 * because it would be applied to real balances.
 */
export async function fetchRatesToBRL(): Promise<CachedRates> {
  const res = await fetch(ENDPOINT, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const perUSD = data?.rates;
  const brlPerUsd = perUSD?.BRL;
  if (typeof brlPerUsd !== 'number' || !(brlPerUsd > 0)) throw new Error('resposta sem cotação do real');

  const rates: RatesToBRL = { BRL: 1, USD: brlPerUsd };
  for (const currency of FOREIGN_CURRENCIES) {
    if (currency === 'USD') continue;
    const perUsd = perUSD?.[currency];
    if (typeof perUsd === 'number' && perUsd > 0) rates[currency] = brlPerUsd / perUsd;
  }

  const cached: CachedRates = { rates, fetchedAt: new Date().toISOString() };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch {
    // a full/blocked storage shouldn't stop the caller using the rate it just got
  }
  return cached;
}

/**
 * Converts minor units of `currency` into BRL centavos at `rate` reais per
 * unit. Both sides are integers, so this rounds once at the end rather than
 * letting float noise through into stored amounts.
 */
export function toBRLCentavos(nativeMinorUnits: number, rate: number): number {
  return Math.round(nativeMinorUnits * rate);
}

/**
 * A foreign-wallet movement is two independent facts — what landed in the
 * wallet, and what left the bank account — with the effective rate derived
 * from them. The quote is only ever a *suggestion* for the BRL side, because
 * a real transfer carries spread and fees the headline rate doesn't show.
 *
 * These two decide when that suggestion may be written, so correcting what you
 * actually paid adjusts the rate instead of silently rewriting how many dollars
 * you bought.
 */

/**
 * BRL centavos to suggest for `nativeMinorUnits`, or `null` to leave the field
 * as it is. A BRL of 0 is treated as untouched even after an edit: it means the
 * field was cleared, so re-suggesting is a help rather than a loss.
 */
export function suggestedBRL(
  nativeMinorUnits: number,
  rate: number,
  state: { brlEdited: boolean; currentBRL: number }
): number | null {
  if (rate <= 0) return null;
  if (state.brlEdited && state.currentBRL !== 0) return null;
  return toBRLCentavos(nativeMinorUnits, rate);
}

/**
 * Whether a BRL figure is a real correction rather than the quote's own guess.
 * Focusing the field and tabbing straight out re-commits the identical number,
 * which must not pin it.
 */
export function isBRLCorrection(nextBRL: number, nativeMinorUnits: number, rate: number): boolean {
  const quoted = rate > 0 ? toBRLCentavos(nativeMinorUnits, rate) : 0;
  return nextBRL !== quoted;
}
