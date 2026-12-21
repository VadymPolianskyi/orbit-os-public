import { useState } from 'react';

interface Props {
  symbol: string;
  size?: number;
  className?: string;
}

// Deterministic tint for the fallback badge, so a coin without an icon still
// looks like itself every time rather than shifting colour between renders.
const TINTS = [
  'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  'bg-violet-500/15 text-violet-600 dark:text-violet-300',
  'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  'bg-teal-500/15 text-teal-600 dark:text-teal-300',
];

function tintFor(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
}

/**
 * Coin logo from public/coins/<SYMBOL>.png, populated by
 * `node scripts/fetch-coin-icons.mjs`.
 *
 * Falls back to a lettered badge when there is no file — a handful of small
 * listings have no CoinGecko image, and non-crypto classes have none at all, so
 * the fallback is the normal path rather than an error case. It keeps the same
 * footprint as the image so table rows stay aligned either way.
 */
export function CoinIcon({ symbol, size = 18, className = '' }: Props) {
  const [failed, setFailed] = useState(false);
  const label = symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || '?';

  if (failed) {
    return (
      <span
        aria-hidden
        className={`inline-flex items-center justify-center rounded-full font-semibold shrink-0 ${tintFor(symbol)} ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(7, Math.round(size * 0.42)) }}
      >
        {label}
      </span>
    );
  }

  return (
    <img
      // Symbols like USDC(BNB) contain characters that need escaping in a URL.
      src={`/coins/${encodeURIComponent(symbol)}.png`}
      alt=""
      aria-hidden
      loading="lazy"
      onError={() => setFailed(true)}
      className={`rounded-full shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
