import { useFinancialStore } from './financialStore';
import { useCreditCardStore } from './creditCardStore';
import { applyFaturaChanges, faturaChanges } from './faturaFollowsCharges';

/**
 * Keeps every card's faturas in step with its charges (see faturaFollowsCharges.ts):
 * once now, then after every change to entries or cards. Idempotent, so its own
 * write settles at once; the result is the same in every browser, so sync agrees.
 */
export function startFaturaFollowsCharges(): () => void {
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    try {
      const { entries } = useFinancialStore.getState();
      const next = applyFaturaChanges(entries, faturaChanges(entries, useCreditCardStore.getState().cards));
      if (next !== entries) useFinancialStore.setState({ entries: next });
    } finally {
      busy = false;
    }
  };
  run();
  const a = useFinancialStore.subscribe((s, prev) => { if (s.entries !== prev.entries) run(); });
  const b = useCreditCardStore.subscribe((s, prev) => { if (s.cards !== prev.cards) run(); });
  return () => { a(); b(); };
}
