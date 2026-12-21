export function formatUSD(value: number): string {
  const abs = Math.abs(value);
  // Sub-cent prices (e.g. LINEA $0.0022, DOGS $0.00018) need extra decimal places
  if (abs > 0 && abs < 0.01) {
    const decimals = abs < 0.0001 ? 6 : 4;
    return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

// Parses a user-typed number in either en-US ("1,234.56") or pt-BR
// ("1.234,56") style. Which separator is the decimal:
//  - both ',' and '.' present → the LAST separator is the decimal, every
//    other separator is a thousands mark;
//  - a single separator of either kind → always the decimal. Quantities here
//    are routinely things like "0.00012345" BTC or "1.234" shares, so a lone
//    '.' followed by 3 digits must NOT be read as a thousands mark;
//  - the same separator repeated → ',' is the decimal at its last position
//    (pt-BR); '.' is the decimal only when followed by 1–2 digits
//    ("1.234.56"), otherwise they are all thousands marks ("1.234.567").
// Anything other than digits, separators and a leading '-' is ignored.
export function parseDecimal(value: string): number {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const clean = trimmed.replace(/[^0-9.,]/g, '');

  const commas = (clean.match(/,/g) ?? []).length;
  const dots = (clean.match(/\./g) ?? []).length;
  const lastSep = Math.max(clean.lastIndexOf(','), clean.lastIndexOf('.'));

  let decimalAt = -1;
  if (lastSep >= 0) {
    if ((commas > 0 && dots > 0) || commas + dots === 1 || clean[lastSep] === ',') {
      decimalAt = lastSep;
    } else if (/^\d{1,2}$/.test(clean.slice(lastSep + 1))) {
      decimalAt = lastSep;
    }
  }

  const intPart = (decimalAt >= 0 ? clean.slice(0, decimalAt) : clean).replace(/[.,]/g, '');
  const fracPart = decimalAt >= 0 ? clean.slice(decimalAt + 1) : '';
  const num = parseFloat(`${intPart || '0'}.${fracPart || '0'}`);
  if (isNaN(num)) return 0;
  return negative ? -num : num;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

// decimals defaults to 8 for share/coin quantities, which can genuinely carry
// that much precision (only trimmed as a ceiling, not padded — 4 shares
// should read "4", not "4.00000000"). Currency-like holdings (BRL, USD, ...)
// should pass 2, which pads as well as trims — they're a running sum of many
// individual money amounts, and plain floating-point addition leaves tiny
// residue past the 2nd decimal (e.g. 0.1 + 0.2 = 0.30000000000000004) that
// has no real meaning for cash, so they should always read like money.
export function formatQuantity(value: number, decimals?: number): string {
  if (decimals !== undefined) {
    return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  // Scale the precision to the size of the holding instead of always allowing
  // 8 decimals, which produced unreadable figures like 23,980.89369599 —
  // thirteen significant digits for a number whose last six mean nothing. A
  // fraction of a coin still keeps its precision, since there the small
  // decimals are the whole holding.
  const abs = Math.abs(value);
  const maximumFractionDigits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 8;
  return value.toLocaleString('en-US', { maximumFractionDigits });
}

const CURRENCY_LOCALES: Record<string, string> = { BRL: 'pt-BR', USD: 'en-US', EUR: 'de-DE', CHF: 'de-CH', UAH: 'uk-UA' };

// Unlike formatUSD (the internal unit of account everywhere else), this
// formats a value in whatever currency it was ORIGINALLY quoted in — used
// where showing the broker's own native-currency figure (e.g. "R$1,500.00"
// for a BRL trade) is the point, not its USD equivalent.
export function formatCurrency(value: number, currency: string): string {
  const locale = CURRENCY_LOCALES[currency] ?? 'en-US';
  return value.toLocaleString(locale, { style: 'currency', currency });
}

// Plain-decimal string for an editable numeric field. `String(1e-7)` is
// "1e-7", and NumberInput strips everything but digits and separators while
// typing — so editing a tiny crypto quantity silently turned it into "17".
// Never uses exponent notation; keeps up to 12 decimals (fewer for large
// integer parts, so float noise past ~15 significant digits isn't shown) and
// trims trailing zeros.
export function formatEditableNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e21) return BigInt(Math.round(value)).toString(); // toFixed goes exponential here
  const intDigits = abs >= 1 ? Math.floor(Math.log10(abs)) + 1 : 1;
  const decimals = Math.max(0, Math.min(12, 15 - intDigits));
  let s = value.toFixed(decimals);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}
