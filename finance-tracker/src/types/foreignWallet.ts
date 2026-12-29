import type { ForeignCurrency } from '../utils/fxRates';

/** Money that reached the card without leaving the Brazilian account (already in Ukraine, a refund, someone paid). */
export interface ForeignTopUp {
  id: string;
  date: string; // 'YYYY-MM-DD'
  amount: number; // minor units of the wallet's currency, > 0
  note?: string;
}

/**
 * A card held in another currency (e.g. a Ukrainian credit card in hryvnia). It can owe:
 * a negative balance is credit used. Its spends, interest and payments from the account are
 * MonthlyEntry rows pointing at `id` (paidFromWallet / walletTransferTo); see
 * CLAUDE.md § Cards in another currency. Every amount here is minor units of `currency`.
 */
export interface ForeignWallet {
  /** Always starts with FOREIGN_WALLET_PREFIX, so it is never mistaken for a person. */
  id: string;
  name: string;
  color: string;
  currency: ForeignCurrency;
  /** Balance at the start of `openingDate`; negative = already owed then. */
  openingBalance: number;
  openingDate: string; // 'YYYY-MM-DD'
  creditLimit?: number;
  /** Interest on what is owed, in % per month. */
  monthlyRate?: number;
  topUps: ForeignTopUp[];
}
