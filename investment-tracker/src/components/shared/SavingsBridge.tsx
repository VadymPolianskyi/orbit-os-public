import { useEffect } from 'react';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import { useWalletStore } from '../../store/walletStore';
import { useFxRates } from '../../hooks/useFxRates';
import { monthlySavingsContributions } from '../../selectors/savingsSelectors';
import { postToHub, isFromHub } from '../../utils/orbitHub';

/**
 * Pushes "what actually got saved, and where" up to the hub, which relays it to
 * the finance app — so a savings plan there can be compared against reality
 * without anyone re-typing it. Outbound only, plus a reply to
 * `request-savings-data` for the case where finance mounts and asks before this
 * app has pushed (iframe load order isn't guaranteed).
 *
 * Payload also carries the current (non-hidden) wallet list — id + name — so
 * finance-tracker can offer a "link this savings goal to a wallet" picker
 * without needing a separate request/response round-trip just for that.
 *
 * A no-op when opened standalone (window.parent === window).
 */
export function SavingsBridge() {
  const transactions = useTransactionStore((s) => s.transactions);
  const assets = useAssetStore((s) => s.assets);
  const wallets = useWalletStore((s) => s.wallets);
  const { rates } = useFxRates();
  const brlRate = rates.BRL;

  useEffect(() => {
    if (window.parent === window) return;

    function send() {
      const months = monthlySavingsContributions(transactions, assets, wallets, brlRate);
      // Each caixinha is listed after its wallet, under the id it has always had —
      // that is what a savings goal on the finance side is linked by.
      const walletList = wallets
        .filter((w) => !w.hidden)
        .flatMap((w) => [
          { id: w.id, name: w.name },
          ...(w.caixinhas ?? []).map((c) => ({ id: c.id, name: `${w.name} · ${c.name}` })),
        ]);
      // The live USD rate too (rates.BRL is USD per 1 real), so finance can turn a
      // salary set in dollars into the reais to expect. Left out until it has loaded.
      const fx = brlRate && brlRate > 0 ? { brlPerUsd: 1 / brlRate, asOf: new Date().toISOString() } : undefined;
      const payload = { months, wallets: walletList, ...(fx ? { fx } : {}) };
      postToHub({ source: 'orbit-investment', type: 'savings-contributions', payload });
    }

    send();

    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      // Finance asks via the hub, which forwards it as 'orbit-hub'; accept
      // finance-tracker's own source too in case it's ever posted directly.
      const source = e.data?.source;
      if (e.data?.type === 'request-savings-data' && (source === 'orbit-hub' || source === 'finance-tracker')) send();
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [transactions, assets, wallets, brlRate]);

  return null;
}
