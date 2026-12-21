import { useEffect } from 'react';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import type { SyncedMonthSavings, SyncedTransaction, SyncedWallet } from '../../types';
import { postToHub, isFromHub } from '../../utils/orbitHub';

/** Shape the Investment app sends — amounts in whole reais/dollars, not centavos. */
interface IncomingMonth {
  month: string;
  depositsUSD: number;
  withdrawalsUSD: number;
  netUSD: number;
  depositsBRL: number;
  withdrawalsBRL: number;
  netBRL: number;
  byDestination: {
    walletId: string;
    wallet: string;
    assetClass: string;
    depositsBRL: number;
    netUSD: number;
    netBRL: number;
    transactions?: { id: string; date: string; type: SyncedTransaction['type']; amountBRL: number; note?: string; currency?: string; nativeAmount?: number }[];
  }[];
}

interface IncomingPayload {
  months: IncomingMonth[];
  wallets: SyncedWallet[];
  /** Live rate, BRL per 1 USD — absent from an Investment build that predates it. */
  fx?: { brlPerUsd?: number; asOf?: string };
}

const toCentavos = (reais: number) => Math.round(reais * 100);

/**
 * Receives realised savings from the Investment app (relayed by the hub) and
 * mirrors them into `investmentSavingsStore`.
 *
 * Always-mounted, and asks once on mount: the two iframes load independently,
 * so Investment may well have pushed before this app was listening. The hub
 * answers from its cache, or forwards the request on.
 *
 * A no-op when opened standalone (window.parent === window) — the last synced
 * copy persists, so the comparison still renders.
 */
export function InvestmentSavingsListener() {
  const replaceAll = useInvestmentSavingsStore((s) => s.replaceAll);
  const setUsdRate = useInvestmentSavingsStore((s) => s.setUsdRate);

  useEffect(() => {
    if (window.parent === window) return;

    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source !== 'orbit-investment' || e.data?.type !== 'savings-contributions') return;
      const payload: IncomingPayload | IncomingMonth[] = e.data.payload;
      // Tolerate the older bare-array shape too, in case a stale cached message
      // (e.g. the hub's in-memory cache from before this payload was extended)
      // ever gets relayed — never crash on it, just skip the wallet list.
      const incomingMonths: IncomingMonth[] = Array.isArray(payload) ? payload : (payload?.months ?? []);
      const incomingWallets: SyncedWallet[] = Array.isArray(payload) ? [] : (payload?.wallets ?? []);

      const months: SyncedMonthSavings[] = incomingMonths
        .filter((m) => typeof m?.month === 'string')
        .map((m) => ({
          month: m.month,
          depositsBRL: toCentavos(m.depositsBRL ?? 0),
          withdrawalsBRL: toCentavos(m.withdrawalsBRL ?? 0),
          netBRL: toCentavos(m.netBRL ?? 0),
          depositsUSD: m.depositsUSD ?? 0,
          netUSD: m.netUSD ?? 0,
          byDestination: (m.byDestination ?? []).map((d) => ({
            walletId: d.walletId,
            wallet: d.wallet,
            assetClass: d.assetClass,
            depositsBRL: toCentavos(d.depositsBRL ?? 0),
            netBRL: toCentavos(d.netBRL ?? 0),
            // Absent from an Investment build that predates it — leave it
            // undefined rather than [] so the UI can tell "none" from "unknown".
            ...(Array.isArray(d.transactions)
              ? {
                  transactions: d.transactions
                    .filter((t) => typeof t?.date === 'string' && (t.type === 'deposit' || t.type === 'withdrawal'))
                    .map((t) => ({
                      id: String(t.id),
                      date: t.date,
                      type: t.type,
                      amountBRL: toCentavos(t.amountBRL ?? 0),
                      ...(t.note ? { note: t.note } : {}),
                      ...(typeof t.currency === 'string' && typeof t.nativeAmount === 'number'
                        ? { currency: t.currency, nativeAmount: toCentavos(t.nativeAmount) }
                        : {}),
                    })),
                }
              : {}),
          })),
        }));
      replaceAll(months, incomingWallets);

      const fx = Array.isArray(payload) ? undefined : payload?.fx;
      if (fx && typeof fx.brlPerUsd === 'number' && Number.isFinite(fx.brlPerUsd) && fx.brlPerUsd > 0) {
        setUsdRate({ brlPerUsd: fx.brlPerUsd, asOf: typeof fx.asOf === 'string' ? fx.asOf : new Date().toISOString() });
      }
    }

    window.addEventListener('message', onMessage);
    postToHub({ source: 'finance-tracker', type: 'request-savings-data' });
    return () => window.removeEventListener('message', onMessage);
  }, [replaceAll, setUsdRate]);

  return null;
}
