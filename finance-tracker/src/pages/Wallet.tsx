import { RefundButton } from '../components/refund/RefundButton';
import { RefundBadge } from '../components/refund/RefundBadge';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowDownLeft, ChevronDown, ChevronLeft, ChevronRight, ShoppingBag, Send, Trash2, Sparkles, Undo2, Plus } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { getMe, personName, subscribeMe } from '../sync/people';
import { isWalletReturn, walletMonthStats, walletPeople, walletSummary } from '../selectors/walletSelectors';
import { WalletMoveForm } from '../components/wallet/WalletMoveForm';
import { monthResto } from '../selectors/monthSelectors';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { formatBRL, formatCurrency, monthNameFull } from '../utils/formatters';
import { getTodayISO, formatDayHeader, getCurrentYearMonth } from '../utils/dateUtils';
import { Modal } from '../components/shared/Modal';
import { AmountInput } from '../components/shared/AmountInput';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import type { MonthlyEntry, WalletEarning } from '../types';
import { useForeignWalletStore } from '../store/foreignWalletStore';
import { foreignWalletSummary } from '../selectors/foreignWalletSelectors';
import { ForeignWalletPanel } from '../components/wallet/ForeignWalletPanel';
import { ForeignWalletForm } from '../components/wallet/ForeignWalletForm';
import { INPUT, LABEL } from '../components/wallet/styles';
import { t } from '../i18n';
import { lazyChart } from '../shell/lazyChart';

const DailySpendingChart = lazyChart(() => import('../components/insights/DailySpendingChart'), 'DailySpendingChart', 320);


/**
 * Carteiras: the shared account (this month's Resto) next to one person's wallet (money sent
 * minus what they spent from it), picked in the tabs. Sending counts in Resto like any money
 * out, and what is sent back returns to it; wallet spends are logged in Gastos avulsos with
 * "Como pagou? → Carteira …" and only say what it was for.
 */
export function Wallet() {
  const me = useSyncExternalStore(subscribeMe, getMe);
  const people = walletPeople(me?.people.map((p) => p.id) ?? []);
  const foreign = useForeignWalletStore((s) => s.wallets);
  const [addingForeign, setAddingForeign] = useState(false);
  // The wallet last looked at in this browser, else one's own.
  const [person, setPerson] = useState(() => {
    const wanted = [localStorage.getItem('finance:wallet-person'), me?.id];
    return wanted.find((p): p is string => !!p && (people.includes(p) || foreign.some((w) => w.id === p))) ?? people[0];
  });
  const pick = (p: string) => { localStorage.setItem('finance:wallet-person', p); setPerson(p); };
  const entries = useFinancialStore((s) => s.entries);
  const monthConfigs = useFinancialStore((s) => s.monthConfigs);
  const deleteEntry = useFinancialStore((s) => s.deleteEntry);
  const walletEarnings = useFinancialStore((s) => s.walletEarnings);
  const deleteWalletEarning = useFinancialStore((s) => s.deleteWalletEarning);
  const [earning, setEarning] = useState(false);
  const [pendingEarningDelete, setPendingEarningDelete] = useState<WalletEarning | null>(null);
  const categories = useCategoryStore((s) => s.categories);
  const savings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();
  const current = getCurrentYearMonth();
  const [{ year, month }, setYm] = useState(current);
  const isCurrent = year === current.year && month === current.month;
  const shift = (d: number) => setYm(({ year: y, month: m }) => {
    const n = y * 12 + (m - 1) + d;
    return { year: Math.floor(n / 12), month: (n % 12) + 1 };
  });
  const summary = useMemo(() => walletSummary(entries, person, walletEarnings), [entries, person, walletEarnings]);
  const st = useMemo(() => walletMonthStats(summary, year, month, getTodayISO()), [summary, year, month]);
  const [moving, setMoving] = useState<'send' | 'back' | null>(null);
  // The daily chart is extra: folded away unless the person opened it (remembered per browser).
  const [showChart, setShowChart] = useState(() => localStorage.getItem('finance:wallet-chart') === 'open');
  const toggleChart = () => setShowChart((v) => {
    localStorage.setItem('finance:wallet-chart', v ? 'closed' : 'open');
    return !v;
  });
  const [pendingDelete, setPendingDelete] = useState<MonthlyEntry | null>(null);
  const first = personName(person).split(' ')[0];

  const openForeign = foreign.find((w) => w.id === person);

  // The shared account — the selected month's real Resto, the Dashboard's figure.
  const monthEntries = entries.filter((e) => e.year === year && e.month === month);
  const config = monthConfigs.find((c) => c.year === year && c.month === month);
  const resto = monthResto(config, monthEntries, savings.filter((x) => x.year === year && x.month === month), caixinhaFlow(year, month).net);
  const amt = (e: MonthlyEntry) => e.actualAmount ?? e.plannedAmount;
  const catOf = (id: string) => categories.find((c) => c.id === id);
  const catLabel = (id: string) => { const c = catOf(id); return c ? `${c.icon ?? ''} ${c.name}`.trim() : ''; };
  const top = st.byCategory[0];
  const monthLabel = `${monthNameFull(month)}/${year}`;
  const maxCat = top?.[1] ?? 0;

  // Plain buttons, not a component: the page re-renders them with everything else.
  const tab = (id: string, icon: string, label: string, value: string) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={id === person}
      onClick={() => pick(id)}
      className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 text-sm rounded-xl border transition-colors ${
        id === person
          ? 'border-pink-500 bg-pink-50 text-pink-700 dark:border-pink-400 dark:bg-pink-500/10 dark:text-pink-300'
          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white hover:dark:bg-slate-900'
      }`}
    >
      <span className="font-medium">{icon} {label}</span>
      <span className="tabular-nums">{value}</span>
    </button>
  );
  const tabs = (
    <>
      <div className="flex gap-2 mb-5 overflow-x-auto">
        <div role="tablist" aria-label={t('wallet.person')} className="flex gap-2">
          {people.map((p) => tab(p, '👛', personName(p).split(' ')[0], formatBRL(p === person ? summary.balance : walletSummary(entries, p, walletEarnings).balance)))}
          {foreign.map((w) => tab(w.id, '💳', w.name, formatCurrency(foreignWalletSummary(w, entries, getTodayISO()).balance, w.currency)))}
        </div>
        <button type="button" onClick={() => setAddingForeign(true)} className="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-white hover:dark:bg-slate-900">
          <Plus size={15} /> {t('fxw.new')}
        </button>
      </div>
      {addingForeign && <ForeignWalletForm onSaved={pick} onClose={() => setAddingForeign(false)} />}
    </>
  );

  if (openForeign) {
    return (
      <div className="max-w-[1600px]">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('wallet.pageTitle')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-5">{t('fxw.subtitle')}</p>
        {tabs}
        <ForeignWalletPanel key={openForeign.id} wallet={openForeign} onDeleted={() => pick(people[0])} />
      </div>
    );
  }

  return (
    <div className="max-w-[1600px]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('wallet.pageTitle')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('wallet.pageSubtitle', { name: first })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
            <button onClick={() => shift(-1)} aria-label={t('wallet.prevMonth')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg">
              <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">{monthLabel}</span>
            <button onClick={() => shift(1)} disabled={isCurrent} aria-label={t('wallet.nextMonth')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg disabled:opacity-30">
              <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <button onClick={() => setEarning(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-pink-300 dark:border-pink-500/40 text-pink-700 dark:text-pink-300 hover:bg-pink-50 hover:dark:bg-pink-500/10">
            <Sparkles size={15} /> {t('wallet.earn', { name: first })}
          </button>
          <button onClick={() => setMoving('back')} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-pink-300 dark:border-pink-500/40 text-pink-700 dark:text-pink-300 hover:bg-pink-50 hover:dark:bg-pink-500/10">
            <Undo2 size={15} /> {t('wallet.sendBack')}
          </button>
          <button onClick={() => setMoving('send')} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-pink-600 text-white hover:bg-pink-700">
            <Send size={15} /> {t('wallet.send', { name: first })}
          </button>
        </div>
      </div>

      {tabs}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 space-y-5 min-w-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Side
              title={t('wallet.sideOwner')}
              value={resto.actualSalary === undefined && resto.plannedSalary === 0 ? '—' : formatBRL(resto.resto)}
              valueHint={t('wallet.ownerHint', { month: monthLabel })}
              tone={resto.resto < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}
              stats={[
                [t('wallet.statOneOffs'), formatBRL(resto.quickSpent)],
                [t('wallet.statSentTo', { name: first }), formatBRL(st.sent)],
                ...(st.returned > 0 ? [[t('wallet.statBackFrom', { name: first }), formatBRL(st.returned)] as [string, string]] : []),
              ]}
            />
            <Side
              title={t('wallet.sideOf', { name: first })}
              value={formatBRL(summary.balance)}
              valueHint={summary.balance < 0 ? t('wallet.negative') : t('wallet.balanceHint')}
              tone={summary.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-pink-600 dark:text-pink-400'}
              stats={[
                [t('wallet.statReceived', { month: monthLabel }), formatBRL(st.sent)],
                ...(st.earned > 0 ? [[t('wallet.statEarned', { month: monthLabel }), formatBRL(st.earned)] as [string, string]] : []),
                [t('wallet.statSpent'), formatBRL(st.spent)],
                ...(st.returned > 0 ? [[t('wallet.statReturned'), formatBRL(st.returned)] as [string, string]] : []),
                [t('wallet.statTop'), top ? `${catLabel(top[0])} · ${formatBRL(top[1])}` : '—'],
                [t('wallet.statAllTime'), [
                  t('wallet.allTimeSent', { amount: formatBRL(summary.sent) }),
                  ...(summary.earned > 0 ? [t('wallet.allTimeEarned', { amount: formatBRL(summary.earned) })] : []),
                  t('wallet.allTimeSpent', { amount: formatBRL(summary.spent) }),
                  ...(summary.returned > 0 ? [t('wallet.allTimeReturned', { amount: formatBRL(summary.returned) })] : []),
                ].join(' · ')],
              ]}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5">
            <div className="md:col-span-2">
              <List
                title={t('wallet.transfersMonth', { month: monthLabel })}
                empty={t('wallet.noTransfersMonth')}
                groups={st.transfers.length ? [{ date: '', total: st.sent, rows: st.transfers }] : []}
                icon={(e) => isWalletReturn(e) ? <Undo2 size={14} className="text-emerald-500" /> : <ArrowDownLeft size={14} className="text-pink-500" />}
                categoryLabel={() => ''}
                showDate
                onDelete={setPendingDelete}
              />
              <div className="mt-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                <h2 className="px-4 pt-3 pb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('wallet.earningsMonth', { month: monthLabel })}</h2>
                {st.earnings.length === 0 ? (
                  <p className="px-4 pb-4 text-sm text-slate-400 dark:text-slate-500">{t('wallet.noEarningsMonth')}</p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {st.earnings.map((e) => (
                      <li key={e.id} className="group flex items-center gap-2 px-4 py-2">
                        <Sparkles size={14} className="text-emerald-500" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm text-slate-700 dark:text-slate-200 truncate">{e.note}</div>
                          <div className="text-xs text-slate-400 dark:text-slate-500">{formatDayHeader(e.date)}</div>
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">+{formatBRL(e.amount)}</span>
                        <button onClick={() => setPendingEarningDelete(e)} aria-label={t('wallet.delete')} className="p-1 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100">
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="md:col-span-3">
              <List
                title={t('wallet.spends')}
                empty={t('wallet.noSpendsMonth', { month: monthLabel })}
                groups={st.byDay}
                icon={() => <ShoppingBag size={14} className="text-slate-400" />}
                categoryLabel={(e) => catLabel(e.categoryId)}
                onDelete={setPendingDelete}
              />
            </div>
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">{t('wallet.howToLog', { name: first })}</p>
        </div>

        {/* Analytics: secondary, beside the lists rather than above them. */}
        <aside className="space-y-4 min-w-0" aria-label={t('wallet.analytics')}>
          <div className="grid grid-cols-2 gap-3">
            <Tile label={t('wallet.tilePurchases')} value={String(st.count)} hint={st.count ? t('wallet.tileAvgTicket', { amount: formatBRL(Math.round(st.spent / st.count)) }) : ''} />
            <Tile label={t('wallet.tilePerDay')} value={formatBRL(st.perDay)} hint={isCurrent ? t('wallet.tileSoFar') : ''} />
            <Tile label={t('wallet.tileBiggest')} value={st.biggest ? formatBRL(amt(st.biggest)) : '—'} hint={st.biggest?.name ?? ''} />
            <Tile label={t('wallet.tileUnexplained')} value={formatBRL(st.unexplained)} hint={st.sent > st.returned ? t('wallet.tileExplainedPct', { pct: String(Math.min(100, Math.round((st.spent / (st.sent - st.returned)) * 100))) }) : ''} />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">{t('wallet.byCategory')}</h3>
              {st.byCategory.length === 0 ? (
                <p className="text-sm text-slate-400 dark:text-slate-500">{t('wallet.noSpendsMonth', { month: monthLabel })}</p>
              ) : (
                <ul className="space-y-2.5">
                  {st.byCategory.map(([id, v]) => (
                    <li key={id}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="truncate text-slate-600 dark:text-slate-300">{catLabel(id) || id}</span>
                        <span className="tabular-nums text-slate-700 dark:text-slate-200">
                          {formatBRL(v)} <span className="text-xs text-slate-400 dark:text-slate-500">{Math.round((v / st.spent) * 100)}%</span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-1.5 rounded-full" style={{ width: `${(v / maxCat) * 100}%`, background: catOf(id)?.color ?? '#94a3b8' }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          <button
            onClick={toggleChart}
            aria-expanded={showChart}
            className="w-full flex items-center justify-between gap-2 px-4 py-2.5 text-sm rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/60"
          >
            <span>{t('wallet.chartDaily', { name: first })}</span>
            <ChevronDown size={15} className={`transition-transform ${showChart ? 'rotate-180' : ''}`} />
          </button>
          {showChart && (
            <div className="min-w-0">
              <DailySpendingChart
                entries={st.spends}
                categories={categories}
                year={year}
                month={month}
                title={t('wallet.chartDaily', { name: first })}
                emptyLabel={t('wallet.noSpendsMonth', { month: monthLabel })}
              />
            </div>
          )}
        </aside>
      </div>

      {moving && <WalletMoveForm person={person} back={moving === 'back'} onClose={() => setMoving(null)} />}
      {earning && <EarningForm person={person} onClose={() => setEarning(false)} />}
      {pendingEarningDelete && (
        <ConfirmDialog
          title={t('wallet.deleteTitle')}
          message={t('wallet.deleteMsg', { name: pendingEarningDelete.note, amount: formatBRL(pendingEarningDelete.amount) })}
          confirmLabel={t('wallet.delete')}
          onConfirm={() => { deleteWalletEarning(pendingEarningDelete.id); setPendingEarningDelete(null); }}
          onCancel={() => setPendingEarningDelete(null)}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title={t('wallet.deleteTitle')}
          message={t('wallet.deleteMsg', { name: pendingDelete.name, amount: formatBRL(amt(pendingDelete)) })}
          confirmLabel={t('wallet.delete')}
          onConfirm={() => { deleteEntry(pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm px-4 py-3 min-w-0">
      <div className="text-xs text-slate-400 dark:text-slate-500">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-slate-800 dark:text-slate-100 truncate">{value}</div>
      <div className="text-xs text-slate-400 dark:text-slate-500 truncate h-4">{hint}</div>
    </div>
  );
}

function Side({ title, value, valueHint, tone, stats }: { title: string; value: string; valueHint: string; tone: string; stats: [string, string][] }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{title}</div>
      <div className={`text-2xl font-bold tabular-nums mt-1 ${tone}`}>{value}</div>
      <div className="text-xs text-slate-400 dark:text-slate-500">{valueHint}</div>
      <dl className="mt-3 space-y-1.5">
        {stats.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 text-sm">
            <dt className="shrink-0 text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="tabular-nums text-slate-700 dark:text-slate-200 text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function List({ title, empty, groups, icon, categoryLabel, onDelete, showDate }: {
  title: string; empty: string; groups: { date: string; total: number; rows: MonthlyEntry[] }[]; icon: (e: MonthlyEntry) => React.ReactNode;
  categoryLabel: (e: MonthlyEntry) => string; onDelete: (e: MonthlyEntry) => void; showDate?: boolean;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      <h2 className="px-4 pt-3 pb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h2>
      {groups.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-slate-400 dark:text-slate-500">{empty}</p>
      ) : groups.map((g) => (
        <section key={g.date || 'all'}>
          {g.date && (
            <div className="flex justify-between px-4 py-1.5 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{formatDayHeader(g.date)} · {g.rows.length}</span>
              <span className="tabular-nums">{formatBRL(g.total)}</span>
            </div>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {g.rows.map((e) => {
              const sub = [showDate && e.paidDate ? formatDayHeader(e.paidDate.slice(0, 10)) : '', e.paidTime, categoryLabel(e)].filter(Boolean).join(' · ');
              return (
                <li key={e.id} className="group flex items-center gap-2 px-4 py-2">
                  {icon(e)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200"><span className="truncate">{e.name}</span><RefundBadge entry={e} /></div>
                    {sub && <div className="text-xs text-slate-400 dark:text-slate-500 truncate">{sub}</div>}
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(e.actualAmount ?? e.plannedAmount)}</span>
                  <span className="opacity-0 group-hover:opacity-100"><RefundButton entry={e} className="p-1 rounded" /></span>
                  <button onClick={() => onDelete(e)} aria-label={t('wallet.delete')} className="p-1 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100">
                    <Trash2 size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function EarningForm({ person, onClose }: { person: string; onClose: () => void }) {
  const addWalletEarning = useFinancialStore((s) => s.addWalletEarning);
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const first = personName(person).split(' ')[0];
  const ok = amount > 0 && !!date && note.trim().length > 0;
  function save() {
    if (!ok) return;
    addWalletEarning({ person, amount, date, note: note.trim() });
    onClose();
  }
  return (
    <Modal title={t('wallet.earn', { name: first })} onClose={onClose} size="sm">
      <div className="space-y-3">
        <div>
          <label className={LABEL}>{t('wallet.amount')} *</label>
          <AmountInput value={amount} onChange={setAmount} autoFocus aria-label={t('wallet.amount')} className={INPUT} />
        </div>
        <div>
          <label className={LABEL}>{t('wallet.date')}</label>
          <input type="date" value={date} max={getTodayISO()} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL}>{t('wallet.earnFrom')} *</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('wallet.earnFromPlaceholder')} className={INPUT} />
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500">{t('wallet.earnHint', { name: first })}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="px-3 py-2 text-sm rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{t('wallet.cancel')}</button>
          <button onClick={save} disabled={!ok} className="px-3 py-2 text-sm font-medium rounded-lg bg-pink-600 text-white hover:bg-pink-700 disabled:opacity-40">{t('wallet.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
