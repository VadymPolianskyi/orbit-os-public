import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';
import { useIncomeStore } from '../../store/incomeStore';
import { useSyncSettingsStore } from '../../store/syncSettingsStore';
import { isFromHub, postToHub } from '../../utils/orbitHub';
import {
  parseReceipt, decideReceipt, incomeRecordFor, resolveLegacyQueue, attentionMessage, type SalaryReceipt,
} from './salaryReceiptQueue';
import { t } from '../../i18n';

interface Notice {
  tone: 'success' | 'info';
  message: string;
  /** Offered when a receipt was held back, so the call stays the user's. */
  action?: { label: string; run: () => void };
}

// Listens for salary receipts pushed from Finance (relayed through the Hub)
// and records each as INCOME for its month — see salaryReceiptQueue.ts for why
// this is no longer a wallet Deposit. Nothing to choose, nothing to set up.
// A no-op when opened standalone: Finance only posts this when embedded.
export function SalaryReceiptListener() {
  const addRecord = useIncomeStore((s) => s.addRecord);
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function show(next: Notice, ms = next.action ? 12_000 : 4_000) {
    setNotice(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), ms);
  }

  // Once, on mount: settle anything the old wallet-setup flow left queued, and
  // clear the hub's badge. That queue is what kept re-opening the setup modal
  // — Cancel there only hid it until the next load — so it is emptied here for
  // good rather than shown again.
  useEffect(() => {
    postToHub(attentionMessage(0));
    const { pendingSalaryReceipts, removeSalaryReceipts } = useSyncSettingsStore.getState();
    if (pendingSalaryReceipts.length === 0) return;
    const { toAdd, skippedMonths, processedIds } = resolveLegacyQueue(
      pendingSalaryReceipts,
      useIncomeStore.getState().records
    );
    for (const record of toAdd) addRecord(record);
    removeSalaryReceipts(processedIds);
    const parts: string[] = [];
    if (toAdd.length > 0) {
      const total = toAdd.reduce((s, r) => s + r.amountUSD, 0);
      parts.push(t('salary.addedSynced', { amount: total.toFixed(2) }));
    }
    if (skippedMonths.length > 0) {
      parts.push(t(parts.length ? 'salary.skippedAlso' : 'salary.skippedOnly', { months: skippedMonths.join(', ') }));
    }
    // Deferred a tick: this runs inside an effect, and setting state
    // synchronously there trips react-hooks/set-state-in-effect (the same
    // pattern useStockPrices uses for its first fetch).
    if (parts.length > 0) queueMicrotask(() => show({ tone: 'info', message: `${parts.join('; ')}.` }, 8_000));
  }, [addRecord]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source !== 'finance-tracker' || e.data?.type !== 'salary-receipt') return;
      const receipt: SalaryReceipt | null = parseReceipt(e.data.payload);
      if (!receipt) return;

      const decision = decideReceipt(receipt, useIncomeStore.getState().records);
      switch (decision.kind) {
        case 'skip-nonpositive':
          console.warn('[SalaryReceiptListener] ignoring salary receipt with non-positive amount', receipt);
          return;
        case 'skip-duplicate':
          return;
        case 'skip-month-logged':
          show({
            tone: 'info',
            message: t('salary.monthLogged', { amount: receipt.amountUSD.toFixed(2), month: decision.month }),
            action: {
              label: t('salary.addAnyway'),
              run: () => {
                useIncomeStore.getState().addRecord(incomeRecordFor(receipt));
                show({ tone: 'success', message: t('salary.added', { amount: receipt.amountUSD.toFixed(2), month: decision.month }) });
              },
            },
          });
          return;
        case 'record':
          addRecord(decision.record);
          show({ tone: 'success', message: t('salary.added', { amount: decision.record.amountUSD.toFixed(2), month: decision.record.month }) });
          return;
      }
    }

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [addRecord]);

  if (!notice) return null;
  const Icon = notice.tone === 'success' ? CheckCircle2 : Info;
  return (
    <div
      className={`fixed bottom-4 right-4 z-50 flex items-center gap-3 max-w-md text-white text-sm font-medium pl-4 pr-2 py-3 rounded-xl shadow-lg ${
        notice.tone === 'success' ? 'bg-emerald-600' : 'bg-slate-700'
      }`}
    >
      <Icon size={16} className="shrink-0" />
      <span>{notice.message}</span>
      {notice.action && (
        <button
          onClick={() => {
            const run = notice.action!.run;
            setNotice(null);
            run();
          }}
          className="shrink-0 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
        >
          {notice.action.label}
        </button>
      )}
      <button
        onClick={() => setNotice(null)}
        aria-label={t('salary.dismiss')}
        className="shrink-0 p-1 rounded-lg hover:bg-white/15"
      >
        <X size={14} />
      </button>
    </div>
  );
}
