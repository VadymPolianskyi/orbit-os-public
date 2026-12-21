import { t } from '../i18n';

/**
 * Why a salary receipt can't be synced to the Investment app yet, or null if
 * it can. A receipt with no real USD amount (the BRL→USD rate fetch failed
 * and nothing was typed in) would otherwise be saved as "synced" and create a
 * US$ 0 deposit on the other side.
 */
export function salarySyncError(sync: boolean, amountUSD: number): string | null {
  if (!sync) return null;
  if (!Number.isFinite(amountUSD) || amountUSD <= 0) {
    return t('bbackup.salaryNoUsd');
  }
  return null;
}
