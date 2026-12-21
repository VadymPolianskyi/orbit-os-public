import { t } from '../../i18n';
import { locale } from '../../i18n/lang';

export const fmtKm = (km: number) => `${Math.round(km).toLocaleString('pt-BR')} km`;

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), opts).replace('.', '');
}

/** "3 meses", "12 dias", "1 ano e 2 meses" (in the current language) */
export function fmtSpan(days: number): string {
  const abs = Math.abs(days);
  if (abs < 45) return t('garage.span.days', { count: abs });
  const months = Math.round(abs / 30.4375);
  if (months < 12) return t('garage.span.months', { count: months });
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = t('garage.span.years', { count: y });
  return m ? t('garage.span.yearsMonths', { years, months: t('garage.span.months', { count: m }) }) : years;
}

/** Shade a #rrggbb colour: amount > 0 lightens towards white, < 0 darkens towards black. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
