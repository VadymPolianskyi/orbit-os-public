import { useEffect } from 'react';
import { useFinanceBillsStore, type FinanceCategory } from '../store/financeBillsStore';
import { useHobbyStore } from '../store/hobbyStore';
import { billsToSend, type FinanceBill } from '../utils/hobbyBills';
import { isFromHub, postToHub } from './orbitHub';

/** Finança answers at once; a change still waiting after this long is sent again at its next message. */
const RESEND_MS = 10_000;

/**
 * Hobby costs ↔ Finança's recurring payments, relayed by the hub: receives the payments and
 * categories, and sends the changes Finança hasn't confirmed. See root CLAUDE.md § Hobbies ↔ Finance.
 */
export function FinanceBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    const sentAt = new Map<string, number>();

    function send() {
      if (!useFinanceBillsStore.getState().connected) return;
      const { hobbies, billRemovals } = useHobbyStore.getState();
      for (const payload of billsToSend(hobbies, billRemovals)) {
        if (Date.now() - (sentAt.get(payload.stamp) ?? 0) < RESEND_MS) continue;
        sentAt.set(payload.stamp, Date.now());
        postToHub({ source: 'orbit-goals', type: 'hobby-bill', payload });
      }
    }

    function onMessage(e: MessageEvent) {
      if (!isFromHub(e) || e.data?.source !== 'finance-tracker') return;
      const payload = e.data.payload;
      if (e.data.type === 'finance-bills' && Array.isArray(payload?.bills) && Array.isArray(payload.categories)) {
        useFinanceBillsStore.getState().receive(payload.bills as FinanceBill[], payload.categories as FinanceCategory[]);
        useHobbyStore.getState().adoptBills(payload.bills);
        send();
      }
      if (e.data.type === 'hobby-bill-done' && typeof payload?.id === 'string' && typeof payload.stamp === 'string') {
        useHobbyStore.getState().billDone(payload.id, payload.stamp, typeof payload.error === 'string' ? payload.error : undefined);
      }
    }

    window.addEventListener('message', onMessage);
    const off = useHobbyStore.subscribe(send);
    postToHub({ source: 'orbit-goals', type: 'request-finance-bills' });
    return () => {
      window.removeEventListener('message', onMessage);
      off();
    };
  }, []);

  return null;
}
