import { useState } from 'react';
import { PiggyBank, Plus, ArrowRightLeft } from 'lucide-react';
import { formatPercent, formatUSD } from '../../utils/formatters';
import { isWalletFolded } from '../../selectors/walletTabs';
import { t } from '../../i18n';

export interface CaixinhaRow {
  /** Caixinha id, or '' for the wallet's main balance. */
  key: string;
  name: string;
  valueUSD: number;
  /** The wallet's own currency (e.g. "R$ 1.234,56"), when it has a single one. */
  native: string | null;
  txnCount: number;
}

interface Props {
  walletName: string;
  rows: CaixinhaRow[];
  totalUSD: number;
  totalNative: string | null;
  /** Row key currently narrowing the page, or null for the whole wallet. */
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onAdd: (name: string) => string | null;
  onMove: () => void;
}

/**
 * One wallet, split by caixinha. The wallet's own total sits on top — that is the
 * figure every other screen uses — and each pot below is a slice of it, so the
 * rows always add up to the headline. Clicking a row narrows the whole page (the
 * holdings, the log, the interest card) to that pot.
 */
export function CaixinhaBreakdown({ walletName, rows, totalUSD, totalNative, selectedKey, onSelect, onAdd, onMove }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const err = onAdd(name);
    if (err) { setError(err); return; }
    setName('');
    setError(null);
    setAdding(false);
    setShowEmpty(true); // a caixinha with nothing in it yet must not vanish the moment it is created
  }

  // Emptied-out caixinhas fold away (same rule as emptied wallet tabs); the picked one stays.
  const folded = rows.filter((r) => isWalletFolded({ value: r.valueUSD, explicitlyHidden: false, isSelected: selectedKey === r.key }));
  const visibleRows = showEmpty ? rows : rows.filter((r) => !folded.includes(r));
  const positive = rows.filter((r) => r.valueUSD > 0.005);
  const shareBase = positive.reduce((s, r) => s + r.valueUSD, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <PiggyBank size={15} className="text-emerald-600 dark:text-emerald-400" />
            {t('assets.caixinha.title', { wallet: walletName })}
          </h2>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            {t('assets.caixinha.hint', { wallet: walletName })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {rows.length > 1 && (
            <button
              onClick={onMove}
              className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:dark:text-emerald-400 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 transition-colors"
            >
              <ArrowRightLeft size={12} /> {t('assets.caixinha.moveMoney')}
            </button>
          )}
          <button
            onClick={() => setAdding((v) => !v)}
            className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 rounded-lg px-2.5 py-1.5 transition-colors"
          >
            <Plus size={12} /> {t('assets.caixinha.new')}
          </button>
        </div>
      </div>

      {adding && (
        <form onSubmit={submit} className="flex items-center gap-2 mb-3">
          <input
            autoFocus
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            placeholder={t('assets.caixinha.placeholder')}
            className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          <button type="submit" disabled={!name.trim()} className="bg-emerald-600 text-white rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
            {t('assets.caixinha.add')}
          </button>
          <button type="button" onClick={() => { setAdding(false); setName(''); setError(null); }} className="text-sm text-slate-500 dark:text-slate-400 px-2">
            {t('common.cancel')}
          </button>
        </form>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-400 mb-2">{error}</p>}

      <button
        onClick={() => onSelect(null)}
        className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 mb-2 text-left transition-colors ${
          selectedKey === null
            ? 'bg-emerald-50 dark:bg-emerald-950/30 ring-1 ring-emerald-500/60'
            : 'bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 hover:dark:bg-slate-800'
        }`}
      >
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('assets.caixinha.allOf', { wallet: walletName })}</span>
        <span className="text-right">
          <span className="block text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">{totalNative ?? formatUSD(totalUSD)}</span>
          {totalNative && <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{formatUSD(totalUSD)}</span>}
        </span>
      </button>

      {shareBase > 0 && (
        <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 mb-3 gap-px">
          {positive.map((r, i) => (
            <button
              key={r.key || 'main'}
              onClick={() => onSelect(selectedKey === r.key ? null : r.key)}
              title={`${r.name} · ${formatPercent(r.valueUSD / shareBase)}`}
              className="h-full hover:brightness-125 transition"
              style={{ width: `${(r.valueUSD / shareBase) * 100}%`, backgroundColor: SHADES[i % SHADES.length] }}
            />
          ))}
        </div>
      )}

      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {visibleRows.map((r) => {
          const idx = positive.findIndex((p) => p.key === r.key);
          const selected = selectedKey === r.key;
          return (
            <li key={r.key || 'main'}>
              <button
                onClick={() => onSelect(selected ? null : r.key)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                  selected
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 ring-1 ring-emerald-500/60'
                    : 'bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 hover:dark:bg-slate-800'
                }`}
              >
                <span className="w-2.5 h-8 rounded-full shrink-0" style={{ backgroundColor: idx >= 0 ? SHADES[idx % SHADES.length] : '#94a3b8' }} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{r.name}</span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {shareBase > 0 && r.valueUSD > 0.005 ? t('assets.caixinha.shareOf', { pct: formatPercent(r.valueUSD / shareBase), wallet: walletName }) : r.txnCount === 0 ? t('assets.caixinha.empty') : t('assets.caixinha.txCount', { count: r.txnCount })}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">{r.native ?? formatUSD(r.valueUSD)}</span>
                  {r.native && <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{formatUSD(r.valueUSD)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {folded.length > 0 && (
        <button
          onClick={() => setShowEmpty((v) => !v)}
          className="mt-2 text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 underline decoration-dotted underline-offset-2"
        >
          {showEmpty ? t('assets.caixinha.hideEmpty', { count: folded.length }) : t('assets.caixinha.showEmpty', { count: folded.length })}
        </button>
      )}
    </div>
  );
}

// Slices of one wallet, so they share a hue family instead of the per-wallet palette.
const SHADES = ['#10b981', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1'];
