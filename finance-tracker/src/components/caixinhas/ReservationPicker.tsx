import { useMemo, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { formatBRL } from '../../utils/formatters';
import { searchList } from '../../selectors/caixinhaSelectors';
import { t } from '../../i18n';

export interface PickerOption {
  key: string;
  /** Section header; options of one section stay together, in the order given. */
  section: string;
  title: string;
  detail?: string;
  amount?: number;
  /** Extra words the search should find (card name, month…). */
  keywords?: string;
  /** Coloured dot, e.g. the card's colour. */
  color?: string;
}

interface Props {
  options: PickerOption[];
  value: string;
  onChange: (key: string) => void;
  id?: string;
}

/**
 * "Para quê?" — a search box over a grouped list, instead of a native select
 * that hid the card purchases among dozens of planned lançamentos.
 */
export function ReservationPicker({ options, value, onChange, id = 'caixinha-target' }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const { visible, partial } = useMemo(() => {
    const free = options.filter((o) => o.key === 'free');
    const { items, partial } = searchList(query, options.filter((o) => o.key !== 'free'), (o) => [o.title, o.detail, o.keywords, o.section]);
    return { visible: [...items, ...free], partial };
  }, [options, query]);
  const selected = options.find((o) => o.key === value);

  function pick(key: string) {
    onChange(key);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(visible.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      listRef.current?.querySelector(`[data-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault(); // never submit the form from the search box
      const o = visible[active];
      if (o) pick(o.key);
    } else if (e.key === 'Escape' && query) {
      e.preventDefault();
      e.stopPropagation(); // clear the search, keep the modal open
      setQuery('');
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="relative border-b border-slate-200 dark:border-slate-700">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          placeholder={t('caixinha.searchPlaceholder')}
          autoComplete="off"
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={visible[active] ? `${id}-opt-${active}` : undefined}
          className="w-full pl-8 pr-8 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none"
        />
        {query && (
          <button type="button" onClick={() => { setQuery(''); setActive(0); }} aria-label={t('caixinha.clearSearch')}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X size={14} />
          </button>
        )}
      </div>
      <div ref={listRef} id={`${id}-list`} role="listbox" aria-label={t('caixinha.whatFor')} className="max-h-64 overflow-y-auto bg-white dark:bg-slate-800">
        {partial && (
          <p className="px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">{t('caixinha.closest')}</p>
        )}
        {visible.length === 1 && query && (
          <p className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500">{t('caixinha.nothingFound', { query })}</p>
        )}
        {visible.map((o, i) => {
          const header = i === 0 || visible[i - 1].section !== o.section ? o.section : null;
          const isSel = o.key === value;
          return (
            <div key={o.key}>
              {header && (
                <div className="sticky top-0 z-10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900">
                  {header}
                </div>
              )}
              <button
                type="button"
                id={`${id}-opt-${i}`}
                data-idx={i}
                role="option"
                aria-selected={isSel}
                onClick={() => pick(o.key)}
                onMouseEnter={() => setActive(i)}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm ${
                  isSel ? 'bg-sky-50 dark:bg-sky-900/30' : i === active ? 'bg-slate-50 dark:bg-slate-700/40' : ''
                }`}
              >
                <span className="w-4 shrink-0 text-sky-600 dark:text-sky-400">{isSel && <Check size={14} />}</span>
                {o.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: o.color }} />}
                <span className="flex-1 min-w-0">
                  <span className={`block truncate ${isSel ? 'font-medium text-sky-800 dark:text-sky-200' : 'text-slate-800 dark:text-slate-100'}`}>{o.title}</span>
                  {o.detail && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{o.detail}</span>}
                </span>
                {o.amount !== undefined && (
                  <span className="shrink-0 text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatBRL(o.amount)}</span>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {selected && query && !visible.some((o) => o.key === value) && (
        <p className="px-3 py-1.5 text-xs border-t border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
          {t('caixinha.selected')}<span className="font-medium text-slate-700 dark:text-slate-200">{selected.title}</span>
        </p>
      )}
    </div>
  );
}
