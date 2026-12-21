import { CURRENCY_SYMBOLS } from './fxRates';
import { t, type TKey } from '../i18n';

export function formatBRL(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Same minor-units convention as formatBRL, for a wallet held in another
 * currency. Kept next to formatBRL so a foreign amount can never accidentally
 * render with a R$ in front of it — which is exactly what the USD field in
 * SavingMovementsModal used to do.
 */
export function formatCurrency(minorUnits: number, currency: string): string {
  if (currency === 'BRL') return formatBRL(minorUnits);
  const value = (minorUnits / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${(CURRENCY_SYMBOLS as Record<string, string>)[currency] ?? currency} ${value}`;
}

export function parseBRL(value: string): number {
  // Accepts "1500,50", "1.500,50", "1500.50" or "1,500.50" → centavos. The last
  // ',' or '.' counts as the decimal separator only when exactly 1–2 digits
  // follow it at the end; every other ',' / '.' is a thousands separator — so
  // "1.500" is 1500, not 1,5 (and a numpad '.' decimal isn't silently dropped).
  let clean = value.replace(/[R$\s]/g, '');
  const negative = clean.startsWith('-');
  if (negative) clean = clean.slice(1);
  const decimal = clean.match(/[.,](\d{1,2})$/);
  const intPart = (decimal ? clean.slice(0, decimal.index) : clean).replace(/[.,]/g, '');
  const fracPart = decimal ? decimal[1].padEnd(2, '0') : '00';
  if (!/^\d*$/.test(intPart) || (intPart === '' && !decimal)) return 0;
  const centavos = Number(intPart || '0') * 100 + Number(fracPart);
  return negative ? -centavos : centavos;
}

// Month names follow the person's language (dict/b-dates.ts).
export function monthName(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return '';
  return t(`bdates.m${month}` as TKey);
}

export function monthNameFull(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return '';
  return t(`bdates.full${month}` as TKey);
}

/** 'YYYY-MM' → 'Ago/2027' — for month keys coming from the Investment sync. */
export function formatMonthKey(key: string): string {
  const [year, month] = key.split('-');
  return `${monthName(Number(month))}/${year}`;
}

export function formatPercent(value: number, total: number): string {
  if (total === 0) return '0%';
  return `${Math.round((value / total) * 100)}%`;
}
