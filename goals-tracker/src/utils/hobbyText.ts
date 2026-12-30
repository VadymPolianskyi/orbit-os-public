import { dayOf } from './hobbyCosts';
import type { Hobby, HobbyCost, HobbyExperience } from '../types';
import { locale, t } from '../i18n';

// How hobby numbers read on screen, in the person's language.

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const CENTS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Whole reais. Money keeps the Brazilian format in both languages, like the rest of the suite. */
export const money = (value: number): string => BRL.format(value);

/** A price as typed: with cents only when it has them. */
export const price = (value: number): string => (Number.isInteger(value) ? BRL : CENTS).format(value);

export const amountText = (e: HobbyExperience): string => t(`hobbies.amount.${e.unit}`, { count: e.amount });

/** "10 lessons · 2 years", for the card. */
export const experienceText = (h: Hobby): string => h.experience.map(amountText).join(' · ');

export function rhythmText(h: Hobby): string {
  if (h.slots.length > 0) return t('hobbies.card.perWeek', { n: h.slots.length });
  return t(h.rhythm.per === 'week' ? 'hobbies.card.perWeek' : 'hobbies.card.perMonth', { n: h.rhythm.times });
}

/** 0 = Sunday. Capitalised here: CSS `capitalize` would also do it after the hyphen ("Segunda-Feira"). */
export function weekdayName(day: number, style: 'long' | 'short' = 'long'): string {
  const name = new Date(2026, 1, 1 + day).toLocaleDateString(locale(), { weekday: style }); // 2026-02-01 was a Sunday
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const monthName = (ym: string, style: 'long' | 'short' = 'short'): string =>
  new Date(`${ym}-01T12:00:00`).toLocaleDateString(locale(), { month: style, year: style === 'long' ? 'numeric' : '2-digit' });

/** "R$ 200 a month, by day 10", "R$ 100 each time", "R$ 900 once, Jan 10, 2027". */
export function costText(c: HobbyCost): string {
  const amount = price(c.amount);
  if (c.every === 'once') return t('hobbies.cost.text.once', { amount, date: shortDate(c.firstOn) });
  return t(`hobbies.cost.text.${c.every}`, { amount, day: dayOf(c.firstOn) });
}

export const shortDate = (ymd: string): string =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
