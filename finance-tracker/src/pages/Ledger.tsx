import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine, ArrowUpFromLine, CalendarClock, ChevronLeft, ChevronRight, CreditCard, PiggyBank, Receipt, Search, Wallet, X,
} from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useCaixinhaStore } from '../store/caixinhaStore';
import { useSavingsStore } from '../store/savingsStore';
import { useEntryEditor } from '../components/budget/useEntryEditor';
import { useCaixinhaActions } from '../components/caixinhas/useCaixinhaActions';
import { AddedByBadge } from '../components/shared/AddedByBadge';
import { buildLedger, groupByDay, ledgerTotals, type LedgerKind, type LedgerRow } from '../selectors/ledgerSelectors';
import { matchesQuery } from '../selectors/caixinhaSelectors';
import { formatBRL, monthNameFull } from '../utils/formatters';
import { formatDayHeader, getCurrentYearMonth } from '../utils/dateUtils';
import { t, type TKey } from '../i18n';

type Period = 'month' | 'year' | 'all';
type KindFilter = 'all' | LedgerKind;
type StatusFilter = 'all' | 'paid' | 'pending';
/** 'all', 'account' (no card) or a card id. */
type MethodFilter = string;

const KINDS: { key: KindFilter; label: TKey }[] = [
  { key: 'all', label: 'ledger.kindAll' },
  { key: 'avulso', label: 'ledger.kindAvulso' },
  { key: 'planned', label: 'ledger.kindPlanned' },
  { key: 'caixinha', label: 'ledger.kindCaixinha' },
  { key: 'savings', label: 'ledger.kindSavings' },
];

const chip = (active: boolean) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
    active
      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-400/10 dark:text-sky-300'
      : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 hover:dark:bg-slate-800'
  }`;
const SELECT =
  'border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500';

/** Extrato: every money movement in one list — avulsos, planned lançamentos, caixinhas, Poupança. */
export function Ledger() {
  const now = getCurrentYearMonth();
  const [period, setPeriod] = useState<Period>('month');
  const [year, setYear] = useState(now.year);
  const [month, setMonth] = useState(now.month);
  const [kind, setKind] = useState<KindFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [method, setMethod] = useState<MethodFilter>('all');
  const [categoryId, setCategoryId] = useState('all');
  const [query, setQuery] = useState('');

  const entries = useFinancialStore((s) => s.entries);
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const savings = useSavingsStore((s) => s.monthlySavings);
  const goals = useSavingsStore((s) => s.goals);
  const categories = useCategoryStore((s) => s.categories);
  const cards = useCreditCardStore((s) => s.cards);
  const editor = useEntryEditor();
  const caixinhaActions = useCaixinhaActions();
  const navigate = useNavigate();

  const all = useMemo(() => buildLedger({ entries, caixinhas, savings, goals }), [entries, caixinhas, savings, goals]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  // Search looks through every period, like Gastos avulsos: "uber" should find every ride.
  const searching = query.trim().length > 0;
  const rows = useMemo(() => all.filter((r) => {
    if (!searching) {
      if (period === 'month' && (r.year !== year || r.month !== month)) return false;
      if (period === 'year' && r.year !== year) return false;
    }
    if (kind !== 'all' && r.kind !== kind) return false;
    if (status !== 'all' && r.status !== status) return false;
    if (method === 'account' && r.cardId) return false;
    if (method !== 'all' && method !== 'account' && r.cardId !== method) return false;
    if (categoryId !== 'all' && r.categoryId !== categoryId) return false;
    if (searching && !matchesQuery(query, r.name, r.comment, r.categoryId ? catById.get(r.categoryId)?.name : undefined)) return false;
    return true;
  }), [all, searching, period, year, month, kind, status, method, categoryId, query, catById]);

  const totals = ledgerTotals(rows);
  const days = groupByDay(rows);
  const filtered = kind !== 'all' || status !== 'all' || method !== 'all' || categoryId !== 'all' || searching;

  function step(d: -1 | 1) {
    if (period === 'year') return setYear((y) => y + d);
    const idx = year * 12 + (month - 1) + d;
    setYear(Math.floor(idx / 12));
    setMonth((idx % 12) + 1);
  }
  function clearFilters() {
    setKind('all'); setStatus('all'); setMethod('all'); setCategoryId('all'); setQuery('');
  }
  function openRow(r: LedgerRow) {
    if (r.entry) {
      if (r.status === 'pending') editor.pay(r.entry);
      else editor.edit(r.entry);
    } else if (r.caixinhaId) {
      const c = caixinhas.find((x) => x.id === r.caixinhaId);
      if (c) caixinhaActions.open(c);
    } else if (r.kind === 'savings') navigate('/savings');
  }

  const periodLabel = searching
    ? t('ledger.searchingAll')
    : period === 'month' ? `${monthNameFull(month)} ${year}` : period === 'year' ? String(year) : t('ledger.allTime');

  return (
    <div className="space-y-4">
      {/* Header: title, period switch and navigator */}
      <div className="relative md:sticky md:top-[var(--bar,0px)] z-20 -mx-3 -mt-3 px-3 pt-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8 pb-3 bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('ledger.title')}</h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('ledger.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900" role="group" aria-label={t('ledger.period')}>
              {(['month', 'year', 'all'] as const).map((p) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-medium ${period === p ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800'}`}>
                  {t(p === 'month' ? 'ledger.month' : p === 'year' ? 'ledger.year' : 'ledger.all')}
                </button>
              ))}
            </div>
            {period !== 'all' && (
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
                <button type="button" onClick={() => step(-1)} aria-label={t('ledger.prev')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg">
                  <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
                </button>
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[112px] text-center">
                  {period === 'month' ? `${monthNameFull(month)} ${year}` : year}
                </span>
                <button type="button" onClick={() => step(1)} aria-label={t('ledger.next')} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg">
                  <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Search + filters */}
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('ledger.searchPlaceholder')}
            aria-label={t('ledger.searchPlaceholder')}
            className="w-full pl-9 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          {searching && (
            <button type="button" onClick={() => setQuery('')} aria-label={t('ledger.clearSearch')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
              <X size={14} />
            </button>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label={t('ledger.type')}>
          {KINDS.map((k) => (
            <button key={k.key} type="button" className={chip(kind === k.key)} aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>
              {t(k.label)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-0.5 [&>*]:shrink-0">
          <select aria-label={t('ledger.status')} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className={SELECT}>
            <option value="all">{t('ledger.statusAll')}</option>
            <option value="paid">{t('ledger.statusPaid')}</option>
            <option value="pending">{t('ledger.statusPending')}</option>
          </select>
          <select aria-label={t('ledger.method')} value={method} onChange={(e) => setMethod(e.target.value)} className={SELECT}>
            <option value="all">{t('ledger.methodAll')}</option>
            <option value="account">{t('ledger.methodAccount')}</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label={t('ledger.category')} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={SELECT}>
            <option value="all">{t('ledger.categoryAll')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{c.name}</option>)}
          </select>
          {filtered && (
            <button type="button" onClick={clearFilters} className="whitespace-nowrap text-xs text-sky-700 dark:text-sky-300 hover:underline">
              {t('ledger.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {/* Totals for what is shown */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label={t('ledger.statSpent')} value={formatBRL(totals.spent)} cls="text-slate-800 dark:text-slate-100" sub={t('ledger.statSpentHint')} />
        <Stat label={t('ledger.statPending')} value={formatBRL(totals.pending)} cls="text-amber-600 dark:text-amber-400" />
        <Stat label={t('ledger.statSetAside')} value={formatBRL(totals.setAside)} cls="text-sky-700 dark:text-sky-300" />
        <Stat label={t('ledger.statCount')} value={String(rows.length)} cls="text-slate-800 dark:text-slate-100" sub={periodLabel} />
      </div>

      {/* The list, by day */}
      {days.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('ledger.empty')}
          {filtered && (
            <div className="mt-2">
              <button type="button" onClick={clearFilters} className="text-sky-700 dark:text-sky-300 hover:underline">{t('ledger.clearFilters')}</button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {days.map((d) => (
            <section key={d.date} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
              <header className="flex items-center justify-between px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">{formatDayHeader(d.date)}</h2>
                {d.out > 0 && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">−{formatBRL(d.out)}</span>}
              </header>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {d.rows.map((r) => (
                  <Row key={r.key} r={r} onOpen={() => openRow(r)}
                    category={r.categoryId ? catById.get(r.categoryId) : undefined}
                    card={r.cardId ? cardById.get(r.cardId) : undefined} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {editor.element}
      {caixinhaActions.modals}
    </div>
  );
}

function Stat({ label, value, cls, sub }: { label: string; value: string; cls: string; sub?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 px-4 py-3">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${cls}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400 dark:text-slate-500 truncate">{sub}</div>}
    </div>
  );
}

function KindIcon({ r }: { r: LedgerRow }) {
  if (r.kind === 'caixinha') {
    return r.flow === 'in' ? <ArrowUpFromLine size={15} /> : r.flow === 'neutral' ? <Receipt size={15} /> : <ArrowDownToLine size={15} />;
  }
  if (r.kind === 'savings') return <PiggyBank size={15} />;
  if (r.status === 'pending') return <CalendarClock size={15} />;
  return r.kind === 'avulso' ? <Wallet size={15} /> : <Receipt size={15} />;
}

function kindLabel(r: LedgerRow): string {
  if (r.kind === 'caixinha') {
    return t(r.movementType === 'deposit' ? 'ledger.cxDeposit' : r.movementType === 'withdrawal' ? 'ledger.cxWithdrawal' : 'ledger.cxPayment');
  }
  if (r.kind === 'savings') return t(r.flow === 'out' ? 'ledger.svDeposit' : 'ledger.svWithdrawal');
  if (r.status === 'pending') return t('ledger.toPay');
  return t(r.kind === 'avulso' ? 'ledger.kindAvulsoOne' : 'ledger.kindPlannedOne');
}

function Row({ r, onOpen, category, card }: {
  r: LedgerRow;
  onOpen: () => void;
  category?: { name: string; color: string; icon?: string };
  card?: { name: string; color: string };
}) {
  const tone = r.kind === 'caixinha' || r.kind === 'savings'
    ? 'bg-sky-50 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300'
    : r.status === 'pending'
      ? 'bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300'
      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  const amountCls = r.flow === 'in'
    ? 'text-emerald-600 dark:text-emerald-400'
    : r.status === 'pending'
      ? 'text-amber-600 dark:text-amber-400'
      : r.flow === 'neutral' ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100';
  const sign = r.flow === 'in' ? '+' : r.flow === 'out' ? '−' : '';
  return (
    <li>
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
        <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${tone}`}>
          <KindIcon r={r} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
            <span className="truncate">{r.name}</span>
            {r.addedBy && <AddedByBadge personId={r.addedBy} />}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="shrink-0">{kindLabel(r)}</span>
            {category && (
              <span className="inline-flex items-center gap-1 truncate">
                · <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: category.color }} />
                <span className="truncate">{category.icon ? `${category.icon} ` : ''}{category.name}</span>
              </span>
            )}
            {card && (
              <span className="inline-flex items-center gap-1 shrink-0">
                · <CreditCard size={11} style={{ color: card.color }} />{card.name}
              </span>
            )}
            {r.comment && r.comment !== r.name && <span className="hidden sm:inline truncate">· {r.comment}</span>}
          </span>
        </span>
        <span className={`shrink-0 text-sm font-semibold tabular-nums ${amountCls}`}>{sign}{formatBRL(r.amount)}</span>
      </button>
    </li>
  );
}
