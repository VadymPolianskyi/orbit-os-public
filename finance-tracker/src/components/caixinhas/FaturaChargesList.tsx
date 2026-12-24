import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { FaturaCharge, FaturaChargeKind } from '../../selectors/caixinhaSelectors';
import { faturaKnownTotal } from '../../selectors/caixinhaSelectors';
import { formatBRL } from '../../utils/formatters';
import { t, locale, type TKey } from '../../i18n';

const GROUPS: { kind: FaturaChargeKind; label: TKey }[] = [
  { kind: 'parcela', label: 'caixinha.groupParcelas' },
  { kind: 'recorrente', label: 'caixinha.groupRecorrentes' },
  { kind: 'compra', label: 'caixinha.groupCompras' },
  { kind: 'outro', label: 'caixinha.groupOutros' },
  { kind: 'estorno', label: 'refund.many' },
];

function detail(c: FaturaCharge): string {
  if (c.installment) return `${c.installment.n}/${c.installment.of}`;
  if (c.entry.paidDate) {
    const [y, m, d] = c.entry.paidDate.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
  }
  return '';
}

/**
 * "What's in this fatura": the card charges the app knows land in it. Only part
 * of a real statement is ever logged, so it shows the known total next to what
 * is being paid and calls the difference "não detalhado" rather than an error.
 */
export function FaturaChargesList({ charges, cardName, paying, onUseKnown, defaultOpen }: {
  charges: FaturaCharge[];
  cardName: string;
  /** What the fatura will have been paid in total (already + now). */
  paying?: number;
  onUseKnown?: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? charges.length <= 6);
  const known = faturaKnownTotal(charges);
  const diff = paying !== undefined ? paying - known : 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left"
        aria-expanded={open}
      >
        {open ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200 flex-1">
          {t('caixinha.inThisFatura', { card: cardName })}
          <span className="text-xs font-normal text-slate-400 dark:text-slate-500"> · {t('caixinha.entries', { count: charges.length })}</span>
        </span>
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(known)}</span>
      </button>

      {open && (
        <div className="px-3 pb-2 space-y-2">
          {charges.length === 0 && (
            <p className="text-xs text-slate-400 dark:text-slate-500">{t('caixinha.noCharges')}</p>
          )}
          {GROUPS.map(({ kind, label }) => {
            const list = charges.filter((c) => c.kind === kind);
            if (list.length === 0) return null;
            return (
              <div key={kind}>
                <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500 mb-0.5">
                  {t(label)} · {formatBRL(faturaKnownTotal(list))}
                </p>
                <ul className="space-y-0.5 max-h-40 overflow-y-auto">
                  {list.map((c) => (
                    <li key={c.entry.id} className="flex items-baseline gap-2 text-xs">
                      <span className="flex-1 min-w-0 truncate text-slate-600 dark:text-slate-300">{c.entry.name}</span>
                      <span className="text-slate-400 dark:text-slate-500 tabular-nums">{detail(c)}</span>
                      <span className="w-20 text-right tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(c.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {paying !== undefined && paying > 0 && (
        <div className="flex items-center gap-2 px-3 py-1.5 border-t border-slate-200 dark:border-slate-700 text-xs">
          <span className="flex-1 text-slate-500 dark:text-slate-400">
            {diff > 0
              ? <>{t('caixinha.notDetailed')}<span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(diff)}</span></>
              : diff < 0
                ? <span className="text-amber-600 dark:text-amber-400">{t('caixinha.payingLess', { amount: formatBRL(-diff) })}</span>
                : <span className="text-emerald-600 dark:text-emerald-400">{t('caixinha.matches')}</span>}
          </span>
          {onUseKnown && known > 0 && (
            <button type="button" onClick={onUseKnown} className="text-sky-600 dark:text-sky-400 hover:underline">
              {t('caixinha.useKnown', { amount: formatBRL(known) })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
