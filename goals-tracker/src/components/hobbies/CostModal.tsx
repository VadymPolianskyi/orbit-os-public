import { useState } from 'react';
import { nanoid } from 'nanoid';
import { Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useFinanceBillsStore } from '../../store/financeBillsStore';
import { useToday } from '../../hooks/useToday';
import { billEvery, ownBillId, type FinanceBill } from '../../utils/hobbyBills';
import { COST_EVERY, costEachMonth, dayOf, monthOf } from '../../utils/hobbyCosts';
import { positive } from '../../utils/hobbyForm';
import { money, price } from '../../utils/hobbyText';
import { BillStatus } from './BillStatus';
import { Choice, INPUT, LABEL, PRIMARY, SECONDARY } from './ui';
import type { CostEvery, Hobby, HobbyBill, HobbyCost } from '../../types';
import { t } from '../../i18n';

type Pay = 'none' | 'new' | 'link';

interface Props {
  /** The hobby it belongs to; one still being typed in has no id yet. */
  hobby: Omit<Hobby, 'id' | 'createdAt'>;
  cost?: HobbyCost; // absent = new
  onSave: (cost: HobbyCost, dropBill: boolean) => void;
  onDelete?: (alsoBill: boolean) => void;
  onClose: () => void;
}

const HINT = 'text-xs text-slate-500 dark:text-slate-450';

/** One cost of a hobby, and the payment in Finança that pays it: a new one, or one already there. */
export function CostModal({ hobby, cost, onSave, onDelete, onClose }: Props) {
  const { bills, categories } = useFinanceBillsStore();
  const today = useToday();
  const [title, setTitle] = useState(cost?.title ?? '');
  const [amount, setAmount] = useState(cost?.amount.toString() ?? '');
  const [every, setEvery] = useState<CostEvery>(cost?.every ?? 'month');
  const [firstOn, setFirstOn] = useState(cost?.firstOn ?? (hobby.startsOn && hobby.startsOn > today ? hobby.startsOn : today));
  const [lastOn, setLastOn] = useState(cost?.lastOn ?? '');
  const [bill, setBill] = useState<HobbyBill | undefined>(cost?.bill);
  const [dropBill, setDropBill] = useState(false);
  const [pay, setPay] = useState<Pay>(!cost?.bill ? 'none' : cost.bill.own ? 'new' : 'link');
  const [categoryId, setCategoryId] = useState(cost?.bill?.categoryId ?? '');
  const [linkedId, setLinkedId] = useState(cost?.bill && !cost.bill.own ? cost.bill.id : '');
  const [asking, setAsking] = useState(false); // what to do with the payment in Finança
  const [tried, setTried] = useState(false);

  const linked = pay === 'link' ? bills.find((b) => b.id === linkedId) : undefined;
  const value = positive(amount);
  const inFinance = bill?.own === true;
  const typed: HobbyCost = { id: cost?.id ?? '', title: title.trim(), amount: value ?? 0, every, firstOn, lastOn: every === 'once' ? undefined : lastOn || undefined };
  const perMonth = value ? costEachMonth({ ...hobby, id: '', createdAt: today }, typed, today) : 0;

  const problem =
    pay === 'link'
      ? !linkedId && t('hobbies.costForm.pickBill')
      : !value
        ? t('hobbies.costForm.needAmount')
        : !firstOn
          ? t('hobbies.costForm.needDate')
          : lastOn && every !== 'once' && lastOn < firstOn
            ? t('hobbies.costForm.endsBefore')
            : pay === 'new' && !categoryId
              ? t('hobbies.costForm.needCategory')
              : pay === 'new' && every === 'session' && hobby.slots.length === 0
                ? t('hobbies.costForm.needDays')
                : pay === 'new' && !inFinance && every === 'once' && monthOf(firstOn) < monthOf(today)
                  ? t('hobbies.costForm.pastDate')
                  : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem) {
      setTried(true);
      return;
    }
    const id = cost?.id ?? nanoid();
    if (pay === 'link') {
      const from: FinanceBill | undefined = linked;
      const base = cost ?? { title: '', amount: 1, every: 'month' as const, firstOn: today };
      onSave(
        {
          ...base,
          id,
          title: title.trim() || from?.name || base.title,
          ...(from ? { amount: from.amount || base.amount, every: billEvery(from), firstOn: `${monthOf(today)}-${String(Math.min(from.payDay ?? 1, 28)).padStart(2, '0')}`, lastOn: undefined } : {}),
          bill: { id: linkedId, own: false },
        },
        dropBill
      );
    } else {
      // A payment once deleted there gets a new id, so the two can never be taken for each other.
      const fresh: HobbyBill = { id: ownBillId(dropBill ? nanoid() : id), own: true, since: monthOf(today) };
      onSave({ ...typed, id, bill: pay === 'new' ? { ...(inFinance ? bill! : fresh), categoryId } : undefined }, dropBill);
    }
    onClose();
  }

  function disconnect(alsoDelete: boolean) {
    setBill(undefined);
    setDropBill(alsoDelete);
    setPay('none');
    setAsking(false);
  }

  const remove = () => (inFinance ? setAsking(true) : finishDelete(dropBill));
  function finishDelete(alsoBill: boolean) {
    onDelete!(alsoBill);
    onClose();
  }

  return (
    <Modal
      title={cost ? t('hobbies.costForm.edit') : t('hobbies.costForm.add')}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {cost && onDelete && (
            <button type="button" onClick={remove} aria-label={t('common.delete')} title={t('common.delete')} className={`${SECONDARY} px-3 py-2.5 hover:text-rose-600 hover:dark:text-rose-400`}>
              <Trash2 size={15} />
            </button>
          )}
          <button type="submit" form="cost-form" className={`${PRIMARY} flex-1 py-2.5`}>{t('common.save')}</button>
        </div>
      }
    >
      <form id="cost-form" onSubmit={submit} className="space-y-4">
        {asking && (
          <div role="alert" className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-400/10 p-3 space-y-2">
            <p className="text-sm text-amber-900 dark:text-amber-200">{t('hobbies.costForm.askBill')}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => finishDelete(true)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.deleteBoth')}</button>
              <button type="button" onClick={() => finishDelete(false)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.deleteHere')}</button>
            </div>
          </div>
        )}
        <label className="block">
          <span className={LABEL}>{t('hobbies.costForm.title')}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('hobbies.costForm.titlePh')} className={INPUT} />
        </label>

        {pay !== 'link' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={LABEL}>{t('hobbies.costForm.amount')}</span>
                <input type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('hobbies.costForm.every')}</span>
                <select value={every} onChange={(e) => setEvery(e.target.value as CostEvery)} className={INPUT}>
                  {COST_EVERY.map((x) => (
                    <option key={x} value={x}>{t(`hobbies.every.${x}`)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={LABEL}>{t(every === 'once' ? 'hobbies.costForm.payOn' : 'hobbies.costForm.firstOn')}</span>
                <input type="date" value={firstOn} onChange={(e) => setFirstOn(e.target.value)} className={INPUT} />
              </label>
              {every !== 'once' && (
                <label className="block">
                  <span className={LABEL}>{t('hobbies.costForm.lastOn')}</span>
                  <input type="date" value={lastOn} onChange={(e) => setLastOn(e.target.value)} className={INPUT} />
                </label>
              )}
            </div>
            {every !== 'once' && firstOn && (
              <p className={HINT}>
                {t('hobbies.costForm.payDay', { day: dayOf(firstOn) })}
                {every !== 'month' && perMonth > 0 && ` ${t('hobbies.costForm.about', { amount: money(perMonth) })}`}
              </p>
            )}
          </>
        )}

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <span className={LABEL}>{t('hobbies.costForm.finance')}</span>
          {inFinance ? (
            <div className="space-y-2">
              <BillStatus cost={cost!} />
              <p className={HINT}>{t('hobbies.costForm.synced')}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => disconnect(true)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.removeThere')}</button>
                <button type="button" onClick={() => disconnect(false)} className={`${SECONDARY} px-3 py-1.5 !text-xs`}>{t('hobbies.costForm.disconnect')}</button>
              </div>
            </div>
          ) : (
            <Choice
              label={t('hobbies.costForm.finance')}
              value={pay}
              onChange={setPay}
              options={(['none', 'new', 'link'] as const).map((v) => ({ value: v, label: t(`hobbies.costForm.pay.${v}`) }))}
            />
          )}
          {pay !== 'none' && categories.length === 0 && <p className="text-sm text-amber-800 dark:text-amber-300">{t('hobbies.costForm.noFinance')}</p>}
          {pay === 'new' && categories.length > 0 && (
            <label className="block">
              <span className={LABEL}>{t('hobbies.costForm.category')}</span>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={INPUT}>
                <option value="">{t('hobbies.costForm.choose')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          )}
          {pay === 'link' && categories.length > 0 && (
            <label className="block">
              <span className={LABEL}>{t('hobbies.costForm.which')}</span>
              <select value={linkedId} onChange={(e) => setLinkedId(e.target.value)} className={INPUT}>
                <option value="">{t('hobbies.costForm.choose')}</option>
                {[...bills]
                  .filter((b) => !b.id.startsWith('hobby-') && b.amount > 0)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((b) => (
                    <option key={b.id} value={b.id}>{b.name} · {price(b.amount)}</option>
                  ))}
              </select>
              <span className={`${HINT} block mt-1`}>{t('hobbies.costForm.linkHint')}</span>
            </label>
          )}
        </div>
        {tried && problem && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{problem}</p>}
      </form>
    </Modal>
  );
}
