import { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus, CheckCircle2, ChevronDown, ChevronRight, Circle, CircleDot, MessageSquare, Pencil, Search, Trash2, X,
} from 'lucide-react';
import { formatBRL, monthNameFull } from '../../../utils/formatters';
import { normalizeName } from '../../../utils/normalizeName';
import { useCreditCardStore } from '../../../store/creditCardStore';
import { RefundButton } from '../../refund/RefundButton';
import { RefundBadge } from '../../refund/RefundBadge';
import { useEntryEditor, nextMonthOf } from '../../budget/useEntryEditor';
import type { CategoryTxn, WindowMonth } from '../../../selectors/categoryDeepDiveSelectors';
import { t, locale, type TKey } from '../../../i18n';
import { isWalletReturn } from '../../../selectors/walletSelectors';

type TypeFilter = 'all' | 'avulso' | 'planejado' | 'cartao';
type SortMode = 'date' | 'amount';

export interface ActiveFilter {
  label: string;
  onClear: () => void;
}

interface Props {
  txns: CategoryTxn[];
  months: WindowMonth[];
  /** Monthly average of the (filtered) window, for each month header's delta. */
  average: number;
  subName: (subKey: string) => string;
  filters: ActiveFilter[];
  /** Set by clicking a chart bar — scrolls that month into view and opens it. */
  focus: { slot: number; nonce: number } | null;
}

const TYPE_LABEL: Record<TypeFilter, TKey> = { all: 'insights.tx.all', avulso: 'dash.lineAvulso', planejado: 'insights.tx.planned', cartao: 'insights.tx.card' };

function matchesType(t: CategoryTxn, f: TypeFilter): boolean {
  if (f === 'all') return true;
  if (f === 'avulso') return t.kind === 'avulso';
  if (f === 'planejado') return t.kind === 'planejado';
  return !!t.entry.creditCardId || t.kind === 'fatura';
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
}

const chip = 'flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded';

/**
 * Every lançamento of the category in the window, month by month, newest
 * first — the list the old panel's "6 maiores gastos" stood in for. Rows are
 * editable in place (edit / pay / delete / promote avulso → next month) via the
 * shared useEntryEditor, and every total on the page recomputes from the store.
 */
export function CategoryTransactions({ txns, months, average, subName, filters, focus }: Props) {
  const getCardById = useCreditCardStore((s) => s.getCardById);
  const editor = useEntryEditor();
  const [search, setSearch] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [sort, setSort] = useState<SortMode>('date');
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const sectionRefs = useRef(new Map<number, HTMLDivElement>());

  useEffect(() => {
    if (!focus) return;
    sectionRefs.current.get(focus.slot)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);

  const words = normalizeName(search).split(/\s+/).filter(Boolean);
  const visible = txns.filter((t) => {
    if (!matchesType(t, type)) return false;
    if (words.length === 0) return true;
    const hay = normalizeName(`${t.entry.name} ${t.entry.comment ?? ''}`);
    return words.every((w) => hay.includes(w));
  });
  const visibleTotal = visible.reduce((s, t) => s + t.spend, 0);

  const bySlot = new Map<number, CategoryTxn[]>();
  for (const t of visible) {
    const list = bySlot.get(t.slot) ?? [];
    list.push(t);
    bySlot.set(t.slot, list);
  }
  const slots = months.map((_, i) => i).reverse().filter((i) => bySlot.has(i));

  const toggle = (slot: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(slot)) next.delete(slot);
      else next.add(slot);
      return next;
    });

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.tx.title')}</h3>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {t('insights.tx.count', { count: visible.length })} · {formatBRL(visibleTotal)}
          </span>
          {filters.map((f) => (
            <button
              key={f.label}
              onClick={f.onClear}
              className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300 hover:bg-blue-100 hover:dark:bg-blue-400/20 transition-colors"
              title={t('insights.tx.clearFilter')}
            >
              {f.label}
              <X size={10} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            {(Object.keys(TYPE_LABEL) as TypeFilter[]).map((k) => (
              <button
                key={k}
                onClick={() => setType(k)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                  type === k ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
                }`}
              >
                {t(TYPE_LABEL[k])}
              </button>
            ))}
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            aria-label={t('insights.tx.sort')}
            className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-700 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="date">{t('insights.tx.byDate')}</option>
            <option value="amount">{t('insights.tx.byAmount')}</option>
          </select>
          <div className="relative">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('insights.tx.search')}
              aria-label={t('insights.tx.searchAria')}
              className="w-40 border border-slate-200 dark:border-slate-700 rounded-lg pl-7 pr-2 py-1 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {slots.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-400 dark:text-slate-500">{t('insights.tx.none')}</div>
      ) : (
        slots.map((slot) => {
          const m = months[slot];
          const list = [...bySlot.get(slot)!];
          if (sort === 'amount') list.sort((a, b) => (b.spend || b.entry.plannedAmount) - (a.spend || a.entry.plannedAmount));
          const total = list.reduce((s, t) => s + t.spend, 0);
          const diff = total - average;
          const notable = average > 0 && Math.abs(diff) > average * 0.15;
          const isFocus = focus?.slot === slot;
          const isOpen = !collapsed.has(slot) || isFocus;
          return (
            <div
              key={slot}
              ref={(el) => {
                if (el) sectionRefs.current.set(slot, el);
                else sectionRefs.current.delete(slot);
              }}
              className="scroll-mt-40"
            >
              <button
                onClick={() => toggle(slot)}
                className={`w-full flex items-center gap-2 px-5 py-2 border-b border-slate-100 dark:border-slate-800 text-left transition-colors ${
                  isFocus ? 'bg-blue-50 dark:bg-blue-400/10' : 'bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 hover:dark:bg-slate-800/70'
                }`}
              >
                {isOpen ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />}
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {monthNameFull(m.month)} {m.year}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {t('insights.tx.count', { count: list.length })}
                </span>
                <span className="flex-1" />
                {notable && (
                  <span className={`text-[11px] tabular-nums ${diff > 0 ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {diff > 0 ? '+' : '−'}{formatBRL(Math.abs(diff))} {t('insights.tx.vsAvg')}
                  </span>
                )}
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(total)}</span>
              </button>
              {isOpen && (
                <div className="divide-y divide-slate-50 dark:divide-slate-800/60">
                  {list.map((tx) => {
                    const e = tx.entry;
                    const partial = !e.isPaid && (e.actualAmount ?? 0) > 0;
                    const payable = tx.kind === 'planejado' || tx.kind === 'cartao' || tx.kind === 'fatura';
                    const amount = tx.counted ? (tx.spend > 0 || e.isPaid ? tx.spend : e.plannedAmount) : (e.actualAmount ?? e.plannedAmount);
                    const pending = tx.counted && tx.spend === 0 && !e.isPaid;
                    const card = e.creditCardId ? getCardById(e.creditCardId) : undefined;
                    const next = nextMonthOf(e.year, e.month);
                    return (
                      <div key={e.id} className={`flex items-center gap-3 px-5 py-2 group hover:bg-slate-50 hover:dark:bg-slate-800/40 transition-colors ${tx.counted ? '' : 'opacity-55'}`}>
                        <div className="w-5 flex-shrink-0 flex justify-center">
                          {payable ? (
                            <button
                              onClick={() => editor.pay(e)}
                              title={e.isPaid ? t('insights.tx.unpay') : partial ? t('insights.tx.partial', { paid: formatBRL(e.actualAmount ?? 0), planned: formatBRL(e.plannedAmount) }) : t('insights.tx.pay')}
                            >
                              {e.isPaid ? (
                                <CheckCircle2 size={17} className="text-emerald-500 dark:text-emerald-400" />
                              ) : partial ? (
                                <CircleDot size={17} className="text-amber-500 dark:text-amber-400" />
                              ) : (
                                <Circle size={17} className="text-slate-300 dark:text-slate-600 hover:text-blue-400" />
                              )}
                            </button>
                          ) : (
                            <span className={`w-1.5 h-1.5 rounded-full ${e.refundOf || isWalletReturn(e) ? 'bg-emerald-400' : 'bg-amber-400'}`} title={e.refundOf ? t('refund.one') : isWalletReturn(e) ? t('wallet.returnOne') : t('insights.avulso')} />
                          )}
                        </div>
                        <span className="w-12 flex-shrink-0 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          {e.paidDate ? shortDate(e.paidDate) : e.dueDayOfMonth ? t('insights.tx.day', { n: e.dueDayOfMonth }) : '—'}
                          {e.paidDate && e.paidTime && <span className="block text-[11px]">{e.paidTime}</span>}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{e.name}</span>
                            {e.comment && (
                              <span title={e.comment} className="flex-shrink-0 text-slate-300 dark:text-slate-600">
                                <MessageSquare size={11} />
                              </span>
                            )}
                            {e.templateId && <span className="flex-shrink-0 text-xs" title={t('insights.tx.recurring')}>🔁</span>}
                            {e.installmentPlanId && tx.kind !== 'parcela' && <span className="flex-shrink-0 text-xs" title={t('insights.tx.installment')}>📊</span>}
                            <RefundBadge entry={e} />
                            {tx.kind === 'avulso' && !e.refundOf && !isWalletReturn(e) && <span className={`${chip} bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-400`}>{t('insights.tx.avulsoChip')}</span>}
                            {card && <span className={`${chip} bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-400`}>💳 {card.name}</span>}
                            {tx.kind === 'fatura' && (
                              <span className={`${chip} bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400`} title={t('insights.tx.faturaTitle')}>
                                {t('insights.tx.faturaChip')}
                              </span>
                            )}
                            {tx.itemised > 0 && (
                              <span className={`${chip} bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400`} title={t('insights.tx.itemisedTitle')}>
                                {t('insights.tx.itemisedChip', { amount: formatBRL(tx.itemised) })}
                              </span>
                            )}
                            {tx.kind === 'parcela' && (
                              <span className={`${chip} bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400`} title={t('insights.tx.parcelaTitle')}>
                                {t('insights.tx.parcelaChip')}
                              </span>
                            )}
                          </div>
                          {/* "Internet / Internet" says nothing twice — only show a subcategory that adds information. */}
                          {e.subcategoryId && normalizeName(subName(e.subcategoryId)) !== tx.nameKey && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{subName(e.subcategoryId)}</div>
                          )}
                        </div>
                        <span
                          className={`text-sm font-medium tabular-nums flex-shrink-0 ${
                            pending ? 'text-slate-400 dark:text-slate-500' : e.refundOf || isWalletReturn(e) ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'
                          }`}
                          title={pending ? t('insights.tx.pendingTitle') : partial ? t('insights.tx.of', { paid: formatBRL(e.actualAmount ?? 0), planned: formatBRL(e.plannedAmount) }) : undefined}
                        >
                          {formatBRL(amount)}
                          {pending && <span className="block text-[10px] font-normal text-right">{t('insights.tx.pending')}</span>}
                        </span>
                        <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
                          <RefundButton entry={e} />
                          {tx.kind === 'avulso' && !e.refundOf && !isWalletReturn(e) && (
                            <button
                              onClick={() => editor.promote(e)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 hover:bg-emerald-50 hover:dark:bg-emerald-400/10 rounded-lg transition-colors"
                              title={t('insights.tx.planFor', { month: monthNameFull(next.month) })}
                            >
                              <CalendarPlus size={13} />
                            </button>
                          )}
                          <button
                            onClick={() => editor.edit(e)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
                            title={t('common.edit')}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => editor.remove(e)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded-lg transition-colors"
                            title={t('common.delete')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}

      {editor.element}
    </div>
  );
}
