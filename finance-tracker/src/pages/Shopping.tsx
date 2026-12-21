import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, ShoppingBasket, X } from 'lucide-react';
import { useShoppingStore } from '../store/shoppingStore';
import { useCategoryStore } from '../store/categoryStore';
import {
  shoppingSummary,
  needByCategory,
  compareOpenItems,
  PRIORITIES,
} from '../selectors/shoppingSelectors';
import { formatBRL } from '../utils/formatters';
import { getTodayISO } from '../utils/dateUtils';
import { normalizeName } from '../utils/normalizeName';
import type { ShoppingItem, ShoppingPriority } from '../types';
import { useEntryEditor } from '../components/budget/useEntryEditor';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { EmptyState } from '../components/shared/EmptyState';
import { FloatingActions } from '../components/shared/FloatingActions';
import { QuickAddBar } from '../components/shopping/QuickAddBar';
import { ShoppingItemForm, type ShoppingDraft } from '../components/shopping/ShoppingItemForm';
import { OpenItemRow } from '../components/shopping/OpenItemRow';
import { BoughtList } from '../components/shopping/BoughtList';
import { BuyItemModal } from '../components/shopping/BuyItemModal';
import { LinkEntryModal } from '../components/shopping/LinkEntryModal';
import { BasketPlannerModal } from '../components/shopping/BasketPlannerModal';
import { NeedPanel } from '../components/shopping/NeedPanel';
import { PRIORITY_DOT, priorityLabel, signedPct } from '../components/shopping/shoppingUi';
import { t } from '../i18n';

type GroupBy = 'category' | 'priority';

/**
 * Lista de compras: what the household still needs to buy, where that need
 * is concentrated, and — once bought — which lançamento paid for it. Never
 * counted in Resto: only the linked lançamento is real money.
 */
export function Shopping() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'bought' ? 'bought' : 'open';
  const setTab = (t: 'open' | 'bought') => setParams(t === 'bought' ? { tab: 'bought' } : {}, { replace: true });

  const items = useShoppingStore((s) => s.items);
  const deleteItem = useShoppingStore((s) => s.deleteItem);
  const { getCategoryById } = useCategoryStore();
  const today = getTodayISO();
  const editor = useEntryEditor();

  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<ShoppingPriority | null>(null);
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('category');
  const [form, setForm] = useState<{ item?: ShoppingItem; draft?: ShoppingDraft } | null>(null);
  const [buying, setBuying] = useState<ShoppingItem | null>(null);
  const [linking, setLinking] = useState<ShoppingItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ShoppingItem | null>(null);
  const [planner, setPlanner] = useState(false);
  // The planner's picks live only for this visit — a basket is a plan for one trip, not data.
  const [basket, setBasket] = useState<{ ids: Set<string>; budget: number } | null>(null);
  const [onlyBasket, setOnlyBasket] = useState(false);

  const summary = useMemo(() => shoppingSummary(items, today), [items, today]);
  const need = useMemo(() => needByCategory(items, today), [items, today]);
  const open = useMemo(() => items.filter((i) => i.status === 'open'), [items]);

  const basketItems = basket ? open.filter((i) => basket.ids.has(i.id)) : [];
  const basketTotal = basketItems.reduce((n, i) => n + i.estimate, 0);

  const words = normalizeName(search).split(/\s+/).filter(Boolean);
  const matches = (i: ShoppingItem) => {
    if (categoryFilter && i.categoryId !== categoryFilter) return false;
    if (words.length === 0) return true;
    const hay = normalizeName(`${i.name} ${i.note ?? ''}`);
    return words.every((w) => hay.includes(w));
  };

  const visibleOpen = open
    .filter(matches)
    .filter((i) => !priorityFilter || i.priority === priorityFilter)
    .filter((i) => !onlyBasket || basket?.ids.has(i.id))
    .sort(compareOpenItems);

  const groups = (() => {
    if (groupBy === 'priority') {
      return PRIORITIES.map((p) => ({ key: p, items: visibleOpen.filter((i) => i.priority === p) })).filter((g) => g.items.length > 0);
    }
    const order = need.map((r) => r.categoryId);
    const map = new Map<string, ShoppingItem[]>();
    for (const i of visibleOpen) map.set(i.categoryId, [...(map.get(i.categoryId) ?? []), i]);
    return [...map.entries()]
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([key, list]) => ({ key, items: list }));
  })();

  const historyItems = items.filter((i) => i.status !== 'open').filter(matches);
  const unlinkedCount = items.filter((i) => i.status === 'bought' && !i.linkedEntryId).length;
  const filterCat = categoryFilter ? getCategoryById(categoryFilter) : undefined;

  return (
    <div>
      {/* Sticky like Spending/Dashboard: the add bar is the action you need at any scroll depth. */}
      <div className="relative md:sticky md:top-[var(--bar,0px)] z-20 -mx-3 -mt-3 px-3 pt-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8 pb-4 mb-2 bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bshop.title')}</h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
              {t('bshop.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPlanner(true)}
            disabled={open.length === 0}
            className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-4 py-2 text-sm font-medium hover:bg-slate-100 hover:dark:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <ShoppingBasket size={16} /> {t('bshop.plan')}
          </button>
        </div>
        <QuickAddBar defaultCategoryId={categoryFilter ?? undefined} onMoreDetails={(draft) => setForm({ draft })} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <Card label={t('bshop.onList')} value={formatBRL(summary.openEstimate)} sub={t('bshop.items', { count: summary.openCount })} />
        <Card
          label={t('bshop.urgents')}
          value={formatBRL(summary.urgentEstimate)}
          sub={t('bshop.items', { count: summary.urgentCount })}
          valueClass={summary.urgentCount > 0 ? 'text-rose-600 dark:text-rose-400' : undefined}
        />
        <Card
          label={t('bshop.boughtMonth')}
          value={formatBRL(summary.boughtThisMonth.actual)}
          sub={summary.boughtThisMonth.count > 0 ? t('bshop.boughtSub', { items: t('bshop.items', { count: summary.boughtThisMonth.count }), amount: formatBRL(summary.boughtThisMonth.estimate) }) : t('bshop.nothingYet')}
          valueClass="text-emerald-600 dark:text-emerald-400"
        />
        <Card
          label={t('bshop.accuracy')}
          value={summary.estimateError === null ? '—' : signedPct(summary.estimateError)}
          sub={
            summary.estimateError === null
              ? t('bshop.accuracyWait')
              : t(summary.estimateError > 0 ? 'bshop.above' : 'bshop.below', { n: summary.estimateSample })
          }
        />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-700">
            <TabButton active={tab === 'open'} onClick={() => setTab('open')}>{t('bshop.toBuy')} <Count n={open.length} /></TabButton>
            <TabButton active={tab === 'bought'} onClick={() => setTab('bought')}>
              {t('bshop.bought')} {unlinkedCount > 0 && <span title={t('bshop.noLink')} className="ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">{t('bshop.unlinked', { n: unlinkedCount })}</span>}
            </TabButton>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[180px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('bshop.searchPh')}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {filterCat && (
              <button type="button" onClick={() => setCategoryFilter(null)} className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-full" style={{ backgroundColor: filterCat.color + '20', color: filterCat.color }}>
                {filterCat.icon} {filterCat.name} <X size={12} />
              </button>
            )}
            {tab === 'open' && (
              <>
                <div className="flex items-center gap-1">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={priorityFilter === p}
                      onClick={() => setPriorityFilter(priorityFilter === p ? null : p)}
                      className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-full border transition-colors ${
                        priorityFilter === p
                          ? 'border-slate-400 dark:border-slate-500 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[p]}`} /> {priorityLabel(p)}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={t('bshop.groupBy')}
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as GroupBy)}
                  className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="category">{t('bshop.byCategory')}</option>
                  <option value="priority">{t('bshop.byPriority')}</option>
                </select>
              </>
            )}
          </div>

          {tab === 'open' && basket && basketItems.length > 0 && (
            <div className="flex items-center gap-3 flex-wrap bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-xl px-4 py-2.5 text-sm">
              <ShoppingBasket size={16} className="text-blue-600 dark:text-blue-400" />
              <span className="text-blue-900 dark:text-blue-100">
                <strong>{t('bshop.basket')}</strong> {t('bshop.basketOf', { items: t('bshop.items', { count: basketItems.length }), total: formatBRL(basketTotal), budget: formatBRL(basket.budget) })}
              </span>
              <span className="flex-1" />
              <button type="button" onClick={() => setOnlyBasket((v) => !v)} className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline">
                {onlyBasket ? t('bshop.showAll') : t('bshop.onlyBasket')}
              </button>
              <button type="button" onClick={() => setPlanner(true)} className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline">{t('bshop.redo')}</button>
              <button type="button" onClick={() => { setBasket(null); setOnlyBasket(false); }} className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:underline">{t('bshop.clear')}</button>
            </div>
          )}

          {tab === 'open' ? (
            open.length === 0 ? (
              <EmptyState icon="🛒" title={t('bshop.empty')} description={t('bshop.emptyDesc')} />
            ) : groups.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">{t('bshop.noMatch')}</p>
            ) : (
              <div className="space-y-4">
                {groups.map((g) => {
                  const total = g.items.reduce((n, i) => n + i.estimate, 0);
                  const cat = groupBy === 'category' ? getCategoryById(g.key) : undefined;
                  const title = groupBy === 'category' ? `${cat?.icon ? `${cat.icon} ` : ''}${cat?.name ?? t('bshop.noCategory')}` : priorityLabel(g.key as ShoppingPriority);
                  return (
                    <section key={g.key} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
                      <header className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                        <h3 className="flex items-center gap-2 text-sm font-semibold" style={cat ? { color: cat.color } : undefined}>
                          {groupBy === 'priority' && <span className={`w-2.5 h-2.5 rounded-full ${PRIORITY_DOT[g.key as ShoppingPriority]}`} />}
                          <span className={groupBy === 'priority' ? 'text-slate-700 dark:text-slate-200' : ''}>{title}</span>
                          <span className="text-xs font-normal text-slate-400 dark:text-slate-500">{g.items.length}</span>
                        </h3>
                        <span className="text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(total)}</span>
                      </header>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {g.items.map((i) => (
                          <OpenItemRow
                            key={i.id}
                            item={i}
                            today={today}
                            inBasket={!!basket?.ids.has(i.id)}
                            showCategory={groupBy === 'priority'}
                            onBuy={() => setBuying(i)}
                            onEdit={() => setForm({ item: i })}
                            onDelete={() => setPendingDelete(i)}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )
          ) : (
            <BoughtList items={historyItems} onLink={setLinking} onOpenEntry={editor.edit} onDelete={setPendingDelete} />
          )}
        </div>

        <aside className="xl:sticky xl:top-44">
          <NeedPanel rows={need} activeCategoryId={categoryFilter} onSelect={setCategoryFilter} />
        </aside>
      </div>

      <FloatingActions
        actions={[
          { label: t('bshop.plan'), icon: <ShoppingBasket size={18} />, onClick: () => setPlanner(true) },
          { label: t('bshop.newItem'), icon: <Plus size={18} />, onClick: () => setForm({}), primary: true },
        ]}
      />

      {form && <ShoppingItemForm item={form.item} initial={form.draft} onClose={() => setForm(null)} />}
      {buying && <BuyItemModal item={buying} onClose={() => setBuying(null)} />}
      {linking && <LinkEntryModal item={linking} onClose={() => setLinking(null)} />}
      {planner && (
        <BasketPlannerModal
          items={items}
          initialBudget={basket?.budget}
          onApply={(ids, budget) => setBasket({ ids: new Set(ids), budget })}
          onClose={() => setPlanner(false)}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title={t('bshop.delTitle')}
          message={
            pendingDelete.linkedEntryId
              ? t('bshop.delLinked', { name: pendingDelete.name })
              : t('bshop.delUnlinked', { name: pendingDelete.name })
          }
          onConfirm={() => { deleteItem(pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
      {editor.element}
    </div>
  );
}

function Card({ label, value, sub, valueClass }: { label: string; value: string; sub: string; valueClass?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
      <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${valueClass ?? 'text-slate-800 dark:text-slate-100'}`}>{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
        active ? 'border-blue-600 text-blue-700 dark:text-blue-400' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-slate-500">{n}</span>;
}
