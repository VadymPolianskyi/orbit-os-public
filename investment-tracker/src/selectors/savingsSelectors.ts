import type { AssetDef, Transaction, Wallet } from '../types';
import { CURRENCY_SYMBOLS } from './portfolioSelectors';
import { LAND_TOTAL_BRL } from '../utils/land';

export interface SavingsDestination {
  walletId: string;
  wallet: string;
  assetClass: string;
  depositsUSD: number;
  depositsBRL: number;
  netUSD: number;
  netBRL: number;
  /** The deposits/withdrawals behind the figures above, oldest first — so the
   * finance app can show what a month's number is made of, not just the sum. */
  transactions: SavingsTransaction[];
}

export interface SavingsTransaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  type: 'deposit' | 'withdrawal';
  amountBRL: number; // always >= 0; direction is `type`
  note?: string;
  /** Set for a foreign-currency cash deposit/withdrawal (USD, EUR, …): what
   * actually moved, in that currency. Its `amountBRL` is then only an estimate
   * at the rate this app knew on that date — the reais really paid aren't
   * recorded here, so the finance app matches on this to find them. */
  currency?: string;
  nativeAmount?: number;
}

export interface MonthlySavings {
  /** 'YYYY-MM' */
  month: string;
  depositsUSD: number;
  withdrawalsUSD: number;
  netUSD: number;
  depositsBRL: number;
  withdrawalsBRL: number;
  netBRL: number;
  /** Where the net for this month landed, largest first. */
  byDestination: SavingsDestination[];
}

/**
 * Money crossing the portfolio boundary. A Buy/Sell only moves value between a
 * cash sweep and a security *inside* the portfolio, so neither is saving —
 * only a Deposit (new money in) or a Withdraw (money taken back out) changes
 * how much has actually been set aside.
 */
const CONTRIBUTION_SIGN: Partial<Record<Transaction['transactionType'], 1 | -1>> = {
  Deposit: 1,
  Withdraw: -1,
};

/**
 * BRL-per-date series built from the app's own records: a currency asset's
 * `Transaction.rate` IS that currency's USD rate on its date. Dense enough to
 * convert historical months without a network call, and self-consistent with
 * every other figure in the app.
 */
export function brlRateSeries(transactions: Transaction[], assets: AssetDef[]): [string, number][] {
  const points: [string, number][] = [];
  for (const t of transactions) {
    if (!(t.rate > 0)) continue;
    if (assets.find((a) => a.id === t.assetId)?.symbol !== 'BRL') continue;
    points.push([t.date, t.rate]);
  }
  return points.sort((a, b) => a[0].localeCompare(b[0]));
}

function rateOn(series: [string, number][], date: string, fallback: number): number {
  if (series.length === 0) return fallback;
  let rate = series[0][1]; // before the first record, the earliest known rate is the best estimate
  for (const [pointDate, value] of series) {
    if (pointDate <= date) rate = value;
    else break;
  }
  return rate;
}

/**
 * Net contributions into the portfolio per calendar month — the "what did I
 * actually save" counterpart to a savings plan kept elsewhere.
 *
 * Reported in both currencies: USD because that's this app's unit of account,
 * and BRL because the finance app plans in reais. A deposit already made in
 * BRL contributes its own `amount` verbatim (exact, no conversion), a land
 * instalment the reais its share of the plot cost; anything else is converted at the BRL rate recorded around that date, not today's, so
 * a past month doesn't drift as the exchange rate moves.
 *
 * Salary relayed in from the finance app is excluded — `SalaryReceiptListener`
 * books those with a `salary-receipt:<id>` marker, and they represent income
 * arriving, not a decision to set money aside. Counting them would also make
 * the two apps circular: finance would be told back what it just sent.
 */
export function monthlySavingsContributions(
  transactions: Transaction[],
  assets: AssetDef[],
  wallets: Wallet[],
  liveBrlRate?: number,
): MonthlySavings[] {
  const series = brlRateSeries(transactions, assets);
  const fallbackRate = liveBrlRate && liveBrlRate > 0 ? liveBrlRate : 0.19;
  // A caixinha is a destination of its own: finance-tracker links savings goals by
  // id, and a caixinha keeps the id it had back when it was a wallet, so a goal
  // linked to "NuBank (Carro)" still finds its money. Its name is "Wallet · Caixinha".
  const walletName = new Map<string, string>();
  for (const w of wallets) {
    walletName.set(w.id, w.name);
    for (const c of w.caixinhas ?? []) walletName.set(c.id, `${w.name} · ${c.name}`);
  }
  const assetById = new Map(assets.map((a) => [a.id, a]));

  const months = new Map<string, MonthlySavings>();
  const destinations = new Map<string, Map<string, SavingsDestination>>();

  for (const t of transactions) {
    const sign = CONTRIBUTION_SIGN[t.transactionType];
    if (!sign) continue;
    if (t.note?.includes('salary-receipt:')) continue;

    const usd = t.amount * t.rate;
    if (!(usd > 0)) continue;

    // A BRL-denominated deposit already carries its real-world amount in
    // `amount` — using it directly avoids a needless round-trip through USD.
    const asset = assetById.get(t.assetId);
    // A land instalment is booked as a fraction of a plot priced in reais, so that
    // fraction gives back the exact reais paid (see utils/land.ts); its USD rate would not.
    const brl = asset && asset.symbol === 'BRL' && CURRENCY_SYMBOLS.has(asset.symbol)
      ? t.amount
      : t.assetClass === 'Land'
        ? t.amount * LAND_TOTAL_BRL
        : usd / rateOn(series, t.date, fallbackRate);

    const month = t.date.slice(0, 7);
    if (!months.has(month)) {
      months.set(month, {
        month,
        depositsUSD: 0, withdrawalsUSD: 0, netUSD: 0,
        depositsBRL: 0, withdrawalsBRL: 0, netBRL: 0,
        byDestination: [],
      });
      destinations.set(month, new Map());
    }
    const row = months.get(month)!;
    if (sign === 1) {
      row.depositsUSD += usd;
      row.depositsBRL += brl;
    } else {
      row.withdrawalsUSD += usd;
      row.withdrawalsBRL += brl;
    }
    row.netUSD += sign * usd;
    row.netBRL += sign * brl;

    const destinationId = t.caixinhaId && walletName.has(t.caixinhaId) ? t.caixinhaId : t.walletId;
    const key = `${destinationId}|${t.assetClass}`;
    const bucket = destinations.get(month)!;
    const existing = bucket.get(key) ?? {
      walletId: destinationId,
      wallet: walletName.get(destinationId) ?? '—',
      assetClass: t.assetClass,
      depositsUSD: 0,
      depositsBRL: 0,
      netUSD: 0,
      netBRL: 0,
      transactions: [],
    };
    if (sign === 1) {
      existing.depositsUSD += usd;
      existing.depositsBRL += brl;
    }
    existing.netUSD += sign * usd;
    existing.netBRL += sign * brl;
    existing.transactions.push({
      id: t.id,
      date: t.date,
      type: sign === 1 ? 'deposit' : 'withdrawal',
      amountBRL: brl,
      ...(t.note ? { note: t.note } : {}),
      ...(asset && asset.symbol !== 'BRL' && CURRENCY_SYMBOLS.has(asset.symbol)
        ? { currency: asset.symbol, nativeAmount: t.amount }
        : {}),
    });
    bucket.set(key, existing);
  }

  for (const [month, row] of months) {
    for (const d of destinations.get(month)!.values()) d.transactions.sort((a, b) => a.date.localeCompare(b.date));
    row.byDestination = [...destinations.get(month)!.values()]
      .filter((d) => Math.abs(d.netUSD) > 0.01 || d.depositsUSD > 0.01)
      .sort((a, b) => b.depositsUSD - a.depositsUSD);
  }

  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}
