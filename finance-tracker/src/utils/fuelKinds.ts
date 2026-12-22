import type { FuelKind } from '../types';
import { t } from '../i18n';
import { normalizeName } from './normalizeName';

export const FUEL_KINDS: Record<FuelKind, { readonly label: string; color: string }> = {
  comum: { get label() { return t('garage.fuelKind.comum'); }, color: '#64748b' },
  aditivada: { get label() { return t('garage.fuelKind.aditivada'); }, color: '#f59e0b' },
  premium: { get label() { return t('garage.fuelKind.premium'); }, color: '#8b5cf6' },
  etanol: { get label() { return t('garage.fuelKind.etanol'); }, color: '#10b981' },
};
export const FUEL_KIND_ORDER = Object.keys(FUEL_KINDS) as FuelKind[];

// Titles the app or the MCP server wrote by themselves, in either language: they follow the fuel when it changes.
const AUTO_TITLES = new Set([
  'Combustível', 'Gasolina comum', 'Gasolina aditivada', 'Gasolina premium', 'Etanol', // i18n-ignore (stored data)
  'Fuel', 'Regular gasoline', 'Additive gasoline', 'Premium gasoline', 'Ethanol', // i18n-ignore (stored data)
]);
export const isAutoFuelTitle = (title: string) => AUTO_TITLES.has(title);

/** "Gasolina aditivada 44L" → aditivada. A bare "Gasolina" says nothing about the kind: undefined. */
export function fuelKindFromText(text: string): FuelKind | undefined {
  const n = normalizeName(text);
  if (/etanol|alcool/.test(n)) return 'etanol';
  if (/podium|premium/.test(n)) return 'premium';
  if (/aditivad/.test(n)) return 'aditivada';
  if (/\bcomum\b/.test(n)) return 'comum';
  return undefined;
}
