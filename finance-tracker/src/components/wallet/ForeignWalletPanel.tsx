import { useMemo, useState } from 'react';
import { ArrowDownLeft, ChevronLeft, ChevronRight, Pencil, Percent, Repeat, ShoppingBag, Trash2 } from 'lucide-react';
import type { ForeignWallet } from '../../types/foreignWallet';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { foreignWalletMonth, foreignWalletSummary, type ForeignRow, type ForeignRowKind } from '../../selectors/foreignWalletSelectors';
import { useFxRates } from '../../hooks/useFxRates';
import { toBRLCentavos } from '../../utils/fxRates';
import { formatBRL, formatCurrency, monthNameFull } from '../../utils/formatters';
import { formatDayHeader, getCurrentYearMonth, getTodayISO } from '../../utils/dateUtils';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { ForeignWalletForm } from './ForeignWalletForm';
import { ForeignEntryForm, ForeignMoveForm } from './ForeignMoveForm';
import { repeatMonthly, type ForeignMove } from '../../store/foreignWalletActions';
import { ConnectedPayments } from './ConnectedPayments';
import { t } from '../../i18n';

const CARD = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 min-w-0';
const SECONDARY = 'flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-cyan-300 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-50 hover:dark:bg-cyan-500/10';
const ICON: Record<ForeignRowKind, React.ReactNode> = {
  spend: <ShoppingBag size={14} className="text-slate-400" />,
  interest: <Percent size={14} className="text-amber-500" />,
  payment: <ArrowDownLeft size={14} className="text-emerald-500" />,
  topUp: <ArrowDownLeft size={14} className="text-emerald-500" />,
};

/** One card in another currency on Carteiras: what is owed, the interest, and the month's movements. */
export function ForeignWalletPanel({ wallet, onDeleted }: { wallet: ForeignWallet; onDeleted: () => void }) {
  const entries = useFinancialStore((s) => s.entries);
  const deleteEntry = useFinancialStore((s) => s.deleteEntry);
  const resetPayment = useFinancialStore((s) => s.resetPayment);
  const deleteTopUp = useForeignWalletStore((s) => s.deleteTopUp);
  const { categories, subcategories } = useCategoryStore();
  const { rates } = useFxRates();
  const rate = rates[wallet.currency] ?? 0;
  const today = getTodayISO();
  const current = getCurrentYearMonth();
  const [{ year, month }, setYm] = useState(current);
  const isCurrent = year === current.year && month === current.month;
  const shift = (d: number) => setYm(({ year: y, month: m }) => {
    const n = y * 12 + (m - 1) + d;
    return { year: Math.floor(n / 12), month: (n % 12) + 1 };
  });
  const sum = useMemo(() => foreignWalletSummary(wallet, entries, today), [wallet, entries, today]);
  const st = useMemo(() => foreignWalletMonth(sum.rows, year, month), [sum, year, month]);
  const [adding, setAdding] = useState<ForeignMove['kind'] | null>(null);
  const [editing, setEditing] = useState<ForeignRow | null>(null);
  const [settings, setSettings] = useState(false);
  const [deleting, setDeleting] = useState<ForeignRow | null>(null);
  const money = (v: number) => formatCurrency(v, wallet.currency);
  const monthLabel = `${monthNameFull(month)}/${year}`;
  const usedPct = wallet.creditLimit ? Math.round((sum.owed / wallet.creditLimit) * 100) : 0;
  const nameOf = (r: ForeignRow) => r.name || t(`fxw.kind.${r.kind}`);
  const categoryOf = (r: ForeignRow) => r.kind === 'spend'
    ? [categories.find((c) => c.id === r.entry?.categoryId)?.name, subcategories.find((s) => s.id === r.entry?.subcategoryId)?.name].filter(Boolean).join(' › ')
    : t(`fxw.kind.${r.kind}`);
  const isBill = (r: ForeignRow) => !!r.entry && !r.entry.isQuickExpense;
  const editedTopUp = editing?.kind === 'topUp' ? wallet.topUps.find((x) => x.id === editing.id) : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1 mr-auto">
          <button onClick={() => shift(-1)} aria-label={t('wallet.prevMonth')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg"><ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" /></button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">{monthLabel}</span>
          <button onClick={() => shift(1)} disabled={isCurrent} aria-label={t('wallet.nextMonth')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg disabled:opacity-30"><ChevronRight size={16} className="text-slate-500 dark:text-slate-400" /></button>
        </div>
        <button onClick={() => setSettings(true)} className={SECONDARY}><Pencil size={15} /> {t('fxw.edit')}</button>
        <button onClick={() => setAdding('interest')} className={SECONDARY}><Percent size={15} /> {t('fxw.addInterest')}</button>
        <button onClick={() => setAdding('payment')} className={SECONDARY}><ArrowDownLeft size={15} /> {t('fxw.addPayment')}</button>
        <button onClick={() => setAdding('spend')} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-cyan-700 text-white hover:bg-cyan-800"><ShoppingBag size={15} /> {t('fxw.addSpend')}</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
        <div className={CARD}>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{t(sum.owed > 0 ? 'fxw.owed' : 'fxw.holds')}</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${sum.owed > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{money(Math.abs(sum.balance))}</div>
          <div className="text-xs text-slate-400 dark:text-slate-500">
            {rate > 0 ? t('fxw.approx', { amount: formatBRL(toBRLCentavos(Math.abs(sum.balance), rate)) }) : t('fxw.noRate')}
          </div>
          {wallet.creditLimit !== undefined && sum.available !== undefined && (
            <div className="mt-3">
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                <div className={`h-1.5 rounded-full ${usedPct >= 90 ? 'bg-red-500' : 'bg-cyan-600'}`} style={{ width: `${Math.min(100, usedPct)}%` }} />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {sum.available < 0 ? t('fxw.overLimit', { amount: money(-sum.available) }) : t('fxw.limitUsed', { pct: usedPct, amount: money(sum.available) })}
              </div>
            </div>
          )}
        </div>
        <div className={CARD}>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{t('fxw.interest')}</div>
          <Stats rows={[
            ...(wallet.monthlyRate ? [
              [t('fxw.interestAccrued'), `≈ ${money(sum.interestAccrued)}`],
              [t('fxw.interestPerMonth'), `≈ ${money(sum.interestPerMonth)}`],
            ] as [string, string][] : []),
            [t('fxw.interestMonth', { month: monthLabel }), money(st.interest)],
            [t('fxw.interestAll'), money(sum.interestCharged)],
          ]} />
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
            {wallet.monthlyRate ? t('fxw.interestHint', { rate: String(wallet.monthlyRate).replace('.', ',') }) : t('fxw.interestNoRate')}
          </p>
        </div>
        <div className={CARD}>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{t('fxw.month', { month: monthLabel })}</div>
          <Stats rows={[[t('fxw.spent'), money(st.spent)], [t('fxw.interest'), money(st.interest)], [t('fxw.paid'), money(st.paid)]]} />
        </div>
      </div>

      <ConnectedPayments wallet={wallet} year={year} month={month} />

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <h2 className="px-4 pt-3 pb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('fxw.movements', { month: monthLabel })}</h2>
        {st.rows.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-slate-400 dark:text-slate-500">{t('fxw.empty', { month: monthLabel })}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {st.rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-4 py-2">
                {ICON[r.kind]}
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-700 dark:text-slate-200 truncate">{nameOf(r)}</div>
                  <div className="text-xs text-slate-400 dark:text-slate-500 truncate">{[formatDayHeader(r.date), categoryOf(r)].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-semibold tabular-nums ${r.delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>{r.delta > 0 ? '+' : '−'}{money(Math.abs(r.delta))}</div>
                  {r.entry && <div className="text-xs tabular-nums text-slate-400 dark:text-slate-500">{formatBRL(r.entry.actualAmount ?? r.entry.plannedAmount)}</div>}
                </div>
                {r.kind === 'spend' && r.entry && !r.entry.templateId && !isBill(r) && <button onClick={() => repeatMonthly(r.entry!, wallet)} aria-label={t('fxw.repeat', { name: nameOf(r) })} title={t('fxw.repeat', { name: nameOf(r) })} className="p-1 text-slate-300 hover:text-cyan-600"><Repeat size={14} /></button>}
                <button onClick={() => setEditing(r)} aria-label={t(r.kind === 'payment' || r.kind === 'topUp' ? 'fxw.editPayment' : r.kind === 'interest' ? 'fxw.editInterest' : 'fxw.editSpend')} className="p-1 text-slate-300 hover:text-cyan-600"><Pencil size={14} /></button>
                <button onClick={() => setDeleting(r)} aria-label={t('wallet.delete')} className="p-1 text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {adding && <ForeignMoveForm wallet={wallet} kind={adding} suggestedNative={adding === 'interest' ? sum.interestAccrued : 0} onClose={() => setAdding(null)} />}
      {editing?.entry && <ForeignEntryForm entry={editing.entry} onClose={() => setEditing(null)} />}
      {editedTopUp && <ForeignMoveForm wallet={wallet} kind="payment" topUp={editedTopUp} onClose={() => setEditing(null)} />}
      {settings && <ForeignWalletForm wallet={wallet} onDeleted={onDeleted} onClose={() => setSettings(false)} />}
      {deleting && (
        <ConfirmDialog
          title={t('wallet.deleteTitle')}
          message={isBill(deleting) ? t('fxw.unpayMsg', { name: nameOf(deleting) }) : t('wallet.deleteMsg', { name: nameOf(deleting), amount: money(Math.abs(deleting.delta)) })}
          confirmLabel={t('wallet.delete')}
          onConfirm={() => { if (isBill(deleting)) resetPayment(deleting.id); else if (deleting.entry) deleteEntry(deleting.id); else deleteTopUp(wallet.id, deleting.id); setDeleting(null); }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function Stats({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="mt-2 space-y-1.5">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 text-sm">
          <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
          <dd className="shrink-0 tabular-nums text-slate-700 dark:text-slate-200">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
