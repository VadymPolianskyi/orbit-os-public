import { useEffect } from 'react';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useTemplateStore } from '../../store/templateStore';
import { billsForGoals, removeHobbyBill, saveHobbyBill } from '../../store/hobbyBills';
import { currentPersonId, personName } from '../../sync/people';
import { isFromHub, postToHub } from '../../utils/orbitHub';

const TELL_AFTER_MS = 300; // a burst of changes is told once

/** Hobbies' costs (goals-tracker, through the hub): tells the recurring payments, and makes the changes asked for. */
export function HobbyBillsBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    let told = '';
    let timer: ReturnType<typeof setTimeout> | undefined;

    function tell(again = false) {
      const payload = billsForGoals(useTemplateStore.getState().templates, useFinancialStore.getState().entries, useCategoryStore.getState().categories);
      const text = JSON.stringify(payload);
      if (text === told && !again) return;
      told = text;
      postToHub({ source: 'finance-tracker', type: 'finance-bills', payload });
    }
    const tellSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(tell, TELL_AFTER_MS);
    };

    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source === 'orbit-hub' && e.data.type === 'request-finance-bills') tell(true);
      if (e.data?.source !== 'orbit-goals' || e.data.type !== 'hobby-bill') return;
      const { op, stamp, order, id } = e.data.payload ?? {};
      if (op !== 'save' && op !== 'remove') return;
      const me = currentPersonId() ?? 'me';
      const error = op === 'save' ? saveHobbyBill(order, { id: me, name: personName(me) }) : removeHobbyBill(id);
      // The new figures first, so Goals has them by the time it hears the change is made.
      tell();
      postToHub({ source: 'finance-tracker', type: 'hobby-bill-done', payload: { id: op === 'save' ? order?.id : id, stamp, ...(error ? { error } : {}) } });
    }

    window.addEventListener('message', onMessage);
    const offs = [useTemplateStore.subscribe(tellSoon), useFinancialStore.subscribe(tellSoon), useCategoryStore.subscribe(tellSoon)];
    tell();
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, []);

  return null;
}
