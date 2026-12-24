import { useCallback, useState, Fragment } from 'react';
import { useOpenFromQuery } from '../hooks/useOpenFromQuery';
import { Plus, Pencil, Trash2, ArrowUpDown, Link2 } from 'lucide-react';
import { useTransactionStore, linkedRowsNote } from '../store/transactionStore';
import { useWalletStore } from '../store/walletStore';
import { useAssetStore } from '../store/assetStore';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { TransactionAssetLabel } from '../components/transactions/TransactionAssetLabel';
import { EmptyState } from '../components/shared/EmptyState';
import { ASSET_CLASSES, TRANSACTION_TYPES } from '../types';
import type { Transaction, AssetClass } from '../types';
import { filterTransactions, sortTransactions, groupTransactionsByMonth, groupLinkedTransactions, transactionValue, type SortField } from '../selectors/transactionSelectors';
import { formatUSD, formatQuantity } from '../utils/formatters';
import { formatDateShort, formatMonthLabel } from '../utils/dateUtils';
import { useClassColors } from '../store/classColorStore';
import { walletColor } from '../utils/walletColors';
import { walletLabel } from '../utils/caixinhas';
import { t as tr } from '../i18n';
import { txTypeLabel, assetClassLabel } from '../utils/labels';

export function TransactionLog() {
  const CLASS_COLORS = useClassColors();
  const { transactions, addTransaction, updateTransaction, deleteTransactionWithLinked } = useTransactionStore();
  const { wallets } = useWalletStore();
  const { assets } = useAssetStore();

  const [assetClassFilter, setAssetClassFilter] = useState('');
  const [walletFilter, setWalletFilter] = useState('');
  const [assetFilter, setAssetFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [showForm, setShowForm] = useState(false);
  useOpenFromQuery(useCallback(() => setShowForm(true), []));
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();

  const walletName = (id: string) => wallets.find((w) => w.id === id)?.name ?? '—';
  const caixinhaName = (t: Transaction) => (t.caixinhaId ? wallets.find((w) => w.id === t.walletId)?.caixinhas?.find((c) => c.id === t.caixinhaId)?.name : undefined);
  const assetSymbol = (id: string) => assets.find((a) => a.id === id)?.symbol ?? '—';

  const filtered = filterTransactions(transactions, {
    assetClass: (assetClassFilter || undefined) as AssetClass | undefined,
    walletId: walletFilter || undefined,
    assetId: assetFilter || undefined,
    transactionType: typeFilter || undefined,
    query: query || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  }, (t) => `${assetSymbol(t.assetId)} ${t.sourceAssetId ? assetSymbol(t.sourceAssetId) : ''} ${walletLabel(t, wallets)} ${t.transactionType} ${t.currency} ${t.note ?? ''}`);
  const anyFilter = !!(assetClassFilter || walletFilter || assetFilter || typeFilter || query || dateFrom || dateTo);
  function clearFilters() {
    setAssetClassFilter(''); setWalletFilter(''); setAssetFilter(''); setTypeFilter('');
    setQuery(''); setDateFrom(''); setDateTo('');
  }
  // Sorted by date, a trade and its auto cash leg go together — trade first, then the leg — as on the asset pages.
  const sortedRows = sortTransactions(filtered, sortField, sortDir);
  const rows = sortField === 'date' ? groupLinkedTransactions(sortedRows) : sortedRows;
  // Month sub-headers only make sense on a genuinely date-ordered list —
  // grouping a table sorted by amount/value into "months" would scatter each
  // month's rows across the whole table instead of keeping them together.
  const monthGroups = sortField === 'date' ? groupTransactionsByMonth(rows) : [{ month: '', transactions: rows }];

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('desc'); }
  }

  function handleDelete(t: Transaction) {
    if (!confirm(tr('log.confirmDelete', { type: txTypeLabel(t.transactionType), amount: formatQuantity(t.amount), symbol: assetSymbol(t.assetId), linked: linkedRowsNote(t.id) }))) return;
    deleteTransactionWithLinked(t.id);
  }

  const canAdd = wallets.length > 0 && assets.length > 0;

  function renderRow(t: Transaction) {
    return (
      <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50/60 hover:dark:bg-slate-800/60 transition-colors group">
        {/* On phones: type under the date, wallet under the asset, quantity under the value. */}
        <td className="px-4 py-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatDateShort(t.date)}
          <span className="sm:hidden block text-[11px] font-normal text-slate-400 dark:text-slate-500">{txTypeLabel(t.transactionType)}</span>
        </td>
        <td className="max-sm:hidden px-3 py-2 text-slate-700 dark:text-slate-200">{txTypeLabel(t.transactionType)}</td>
        <td className="max-sm:hidden px-3 py-2">
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
            style={{ backgroundColor: CLASS_COLORS[t.assetClass] + '1a', color: CLASS_COLORS[t.assetClass] }}
          >
            {assetClassLabel(t.assetClass)}
          </span>
        </td>
        <td className="max-sm:hidden px-3 py-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: walletColor(t.walletId) }} />
            {walletName(t.walletId)}
            {caixinhaName(t) && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{caixinhaName(t)}</span>
            )}
          </span>
        </td>
        <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-200">
          <TransactionAssetLabel transaction={t} assets={assets} />
          {t.linkGroupId && (
            <span
              className="inline-block ml-1.5 -mt-0.5 align-middle text-emerald-500 dark:text-emerald-400"
              title={tr('log.linkedTo', { list: transactions
                .filter((o) => o.id !== t.id && o.linkGroupId === t.linkGroupId)
                .map((o) => `${txTypeLabel(o.transactionType)} ${formatQuantity(o.amount)} ${assetSymbol(o.assetId)}`)
                .join(', ') })}
            >
              <Link2 size={11} />
            </span>
          )}
          <span className="sm:hidden block text-[11px] font-normal text-slate-400 dark:text-slate-500">{walletName(t.walletId)}</span>
        </td>
        <td className="max-sm:hidden px-3 py-2 text-right text-slate-700 dark:text-slate-200">{formatQuantity(t.amount)}</td>
        <td className="max-sm:hidden px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatUSD(t.rate)}</td>
        <td className="px-3 py-2 text-right font-medium text-slate-700 dark:text-slate-200">
          {formatUSD(transactionValue(t))}
          <span className="sm:hidden block text-[11px] font-normal text-slate-400 dark:text-slate-500">{formatQuantity(t.amount)}</span>
        </td>
        <td className="max-sm:hidden px-3 py-2 text-slate-400 dark:text-slate-500 max-w-[160px] truncate" title={t.note}>
          {t.note ?? ''}
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={() => setEditingTransaction(t)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
              <Pencil size={13} />
            </button>
            <button onClick={() => handleDelete(t)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
              <Trash2 size={13} />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{tr('log.title')}</h1>
        <button
          onClick={() => setShowForm(true)}
          disabled={!canAdd}
          title={canAdd ? undefined : tr('log.addFirst')}
          className="flex items-center gap-1.5 bg-emerald-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 transition-colors"
        >
          <Plus size={15} /> {tr('log.new')}
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 mb-4 [&>*]:min-w-0">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('log.searchPlaceholder')}
          aria-label={tr('log.searchLabel')}
          className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-100 max-sm:col-span-2 sm:!min-w-[200px]"
        />
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label={tr('log.fromDate')} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-100" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label={tr('log.toDate')} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-100" />
        <select value={assetClassFilter} onChange={(e) => setAssetClassFilter(e.target.value)} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
          <option value="">{tr('log.allClasses')}</option>
          {ASSET_CLASSES.map((c) => <option key={c} value={c}>{assetClassLabel(c)}</option>)}
        </select>
        <select value={walletFilter} onChange={(e) => setWalletFilter(e.target.value)} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
          <option value="">{tr('log.allWallets')}</option>
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select value={assetFilter} onChange={(e) => setAssetFilter(e.target.value)} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
          <option value="">{tr('log.allAssets')}</option>
          {assets.map((a) => <option key={a.id} value={a.id}>{a.symbol}</option>)}
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
          <option value="">{tr('log.allTypes')}</option>
          {TRANSACTION_TYPES.map((ty) => <option key={ty} value={ty}>{txTypeLabel(ty)}</option>)}
        </select>
        {anyFilter && (
          <>
            <button onClick={clearFilters} className="px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
              {tr('log.clearFilters')}
            </button>
            <span className="self-center text-xs text-slate-400 dark:text-slate-500">{tr('log.countOf', { shown: filtered.length, total: transactions.length })}</span>
          </>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon="🧾"
            title={transactions.length === 0 ? tr('log.emptyTitle') : tr('log.noMatch')}
            description={transactions.length === 0 ? tr('log.emptyDesc') : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                <th className="text-left px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium cursor-pointer" onClick={() => toggleSort('date')}>
                  <span className="inline-flex items-center gap-1">{tr('log.col.date')} <ArrowUpDown size={11} /></span>
                </th>
                <th className="max-sm:hidden text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.type')}</th>
                <th className="max-sm:hidden text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.class')}</th>
                <th className="max-sm:hidden text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.wallet')}</th>
                <th className="text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.asset')}</th>
                <th className="max-sm:hidden text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium cursor-pointer" onClick={() => toggleSort('amount')}>
                  <span className="inline-flex items-center gap-1 justify-end">{tr('log.col.amount')} <ArrowUpDown size={11} /></span>
                </th>
                <th className="max-sm:hidden text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.rate')}</th>
                <th className="text-right px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium cursor-pointer" onClick={() => toggleSort('value')}>
                  <span className="inline-flex items-center gap-1 justify-end">{tr('log.col.value')} <ArrowUpDown size={11} /></span>
                </th>
                <th className="max-sm:hidden text-left px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500 font-medium">{tr('log.col.note')}</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {monthGroups.map((group) => (
                <Fragment key={group.month || 'all'}>
                  {group.month && (
                    <tr className="bg-slate-50/80 dark:bg-slate-800/40">
                      <td colSpan={10} className="px-4 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {formatMonthLabel(group.month)}
                        <span className="ml-2 font-normal text-slate-400 dark:text-slate-500">
                          {tr('log.monthCount', { count: group.transactions.length })}
                        </span>
                      </td>
                    </tr>
                  )}
                  {group.transactions.map(renderRow)}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {showForm && (
        <TransactionForm
          defaultWalletId={walletFilter || undefined}
          onSave={(data) => addTransaction(data)}
          onClose={() => setShowForm(false)}
        />
      )}
      {editingTransaction && (
        <TransactionForm
          transaction={editingTransaction}
          defaultAssetClass={editingTransaction.assetClass}
          onSave={(data) => updateTransaction(editingTransaction.id, data)}
          onClose={() => setEditingTransaction(undefined)}
        />
      )}
    </div>
  );
}
