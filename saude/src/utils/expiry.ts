import type { Medicine, Package } from '../types';
import { addDays, daysBetween, endOfMonthDay, formatDay } from './dates';

export type ExpiryState = 'ok' | 'expiring' | 'expired';

/**
 * Last day the package can be used. A printed 'MM/YYYY' is valid through the
 * last day of that month. An opened liquid/drops/cream also ends
 * `shelfLifeAfterOpeningDays` after opening, whichever comes first.
 */
export function lastValidDay(pkg: Pick<Package, 'expiresOn' | 'openedAt'>, shelfLifeAfterOpeningDays?: number): string {
  const printed = endOfMonthDay(pkg.expiresOn);
  if (pkg.openedAt && shelfLifeAfterOpeningDays && shelfLifeAfterOpeningDays > 0) {
    const afterOpening = addDays(pkg.openedAt, shelfLifeAfterOpeningDays - 1);
    return afterOpening < printed ? afterOpening : printed;
  }
  return printed;
}

export interface PackageStatus {
  state: ExpiryState;
  lastDay: string;
  daysLeft: number; // negative once expired
  openedLimit: boolean; // the after-opening limit is what ends it
}

export function packageStatus(pkg: Package, med: Medicine | undefined, today: string, withinDays: number): PackageStatus {
  const shelf = med?.info?.shelfLifeAfterOpeningDays;
  const lastDay = lastValidDay(pkg, shelf);
  const daysLeft = daysBetween(today, lastDay);
  const state: ExpiryState = daysLeft < 0 ? 'expired' : daysLeft <= withinDays ? 'expiring' : 'ok';
  return { state, lastDay, daysLeft, openedLimit: lastDay !== endOfMonthDay(pkg.expiresOn) };
}

/** Packages still in the cabinet (not used up / discarded), sorted soonest-expiring first. */
export function livePackages(packages: Package[], medicineId: string, med: Medicine | undefined): Package[] {
  return packages
    .filter((p) => p.medicineId === medicineId && !p.archived)
    .sort((a, b) => lastValidDay(a, med?.info?.shelfLifeAfterOpeningDays).localeCompare(lastValidDay(b, med?.info?.shelfLifeAfterOpeningDays)));
}

/** The box to use next: the valid one that expires first, skipping empty ones. */
export function bestPackage(packages: Package[], med: Medicine, today: string): Package | undefined {
  return livePackages(packages, med.id, med).find((p) => p.quantity !== 0 && packageStatus(p, med, today, 0).state !== 'expired');
}

/** '2027-08' → '08/2027'; '2027-08-15' → '15/08/2027' (pt) / '08/15/2027' (en). */
export function formatExpiry(value: string): string {
  return formatDay(value);
}
