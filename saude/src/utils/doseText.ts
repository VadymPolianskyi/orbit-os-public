import type { Lang, MedicineInfo } from '../types';
import type { ResolvedDose } from './dosing';
import { formatUnits } from './dosing';
import { tl } from '../i18n';

const KEEP = new Set(['de', 'do', 'da', 'em', 'ml', 'mg', 'of', 'per']);

/** Plural of a unit label. pt and en get real plurals; uk inflects by number in ways a suffix can't, so it stays as is. */
export function pluralUnit(label: string, lang: Lang): string {
  if (lang === 'uk') return label;
  return label
    .split(' ')
    .map((w) => {
      const lower = w.toLowerCase();
      if (!w || KEEP.has(lower) || /s$/i.test(w)) return w;
      if (lang === 'en') return /(ch|sh|x)$/i.test(w) ? `${w}es` : /[^aeiou]y$/i.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`;
      if (/vel$/i.test(w)) return `${w.slice(0, -3)}veis`;
      if (/[rz]$/i.test(w)) return `${w}es`;
      if (/[aeiouáéíóúâêô]$/i.test(w)) return `${w}s`;
      return w;
    })
    .join(' ');
}

/** "4 acionamentos (200 mcg)": number in the UI locale, mcg under 1 mg. */
function amountText(mg: number, lang: Lang): string {
  const locale = lang === 'pt' ? 'pt-BR' : lang;
  return mg < 1 ? `${Math.round(mg * 1000).toLocaleString(locale)} mcg` : `${(Math.round(mg * 10) / 10).toLocaleString(locale)} mg`;
}

/** "1½ comprimido (750 mg)" in the UI language; '' when no number is known. */
export function doseLabel(info: MedicineInfo, dose: ResolvedDose, lang: Lang): string {
  if (dose.units == null) return '';
  const mg = Object.values(dose.mgByInn)
    .map((v) => amountText(v, lang))
    .join(' + ');
  const unit = tl(info.unitLabel, lang);
  return `${formatUnits(dose.units)} ${dose.units > 1 ? pluralUnit(unit, lang) : unit}${mg ? ` (${mg})` : ''}`;
}

/**
 * How often, as an i18n key + vars. Whole-day intervals read as days
 * ("1× ao dia", "a cada 7 dias") instead of "a cada 168 h".
 */
export function intervalText(dose: Pick<ResolvedDose, 'intervalMinHours' | 'intervalMaxHours'>): { key: 'det.every' | 'det.daily' | 'det.everyDays'; vars: Record<string, string | number> } | null {
  const min = dose.intervalMinHours;
  if (min == null) return null;
  const max = dose.intervalMaxHours && dose.intervalMaxHours !== min ? dose.intervalMaxHours : undefined;
  if (max == null && min >= 24 && min % 24 === 0) return min === 24 ? { key: 'det.daily', vars: {} } : { key: 'det.everyDays', vars: { d: min / 24 } };
  return { key: 'det.every', vars: { h: max != null ? `${min}–${max}` : String(min) } };
}

export function timeLabel(d: Date, locale: string): string {
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

/** "3 h 10 min" */
export function durationLabel(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}
