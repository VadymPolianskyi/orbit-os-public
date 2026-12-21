import { useMemo, useState } from 'react';
import { Search, PlusCircle, Ban } from 'lucide-react';
import { useFinancialStore } from '../../store/financialStore';
import { useShoppingStore } from '../../store/shoppingStore';
import { entryMatchCandidates, searchEntries, itemsByEntry, entryDate, entryAmount, type EntryMatch } from '../../selectors/shoppingSelectors';
import { entryKind, purchasePlanIds } from '../../selectors/categorySpend';
import { formatBRL } from '../../utils/formatters';
import type { ShoppingItem } from '../../types';
import { INPUT, kindLabel, KIND_PILL, shortDate } from './shoppingUi';
import { t } from '../../i18n';

/** What the user picked: an existing lançamento, "register a new avulso", or nothing. */
export type LinkChoice = { type: 'entry'; id: string } | { type: 'new' } | { type: 'none' };

interface Props {
  item: ShoppingItem;
  price: number;
  date: string;
  value: LinkChoice;
  onChange: (c: LinkChoice) => void;
  /** Hide "registrar novo gasto avulso" (e.g. when only re-linking). */
  allowNew?: boolean;
  /** Hide "não vincular". */
  allowNone?: boolean;
}

/**
 * The "Vincular a um lançamento" list: ranked candidates first, then a search
 * over every lançamento, then the two ways out (new avulso / leave unlinked).
 */
export function EntryPicker({ item, price, date, value, onChange, allowNew = true, allowNone = true }: Props) {
  const entries = useFinancialStore((s) => s.entries);
  const items = useShoppingStore((s) => s.items);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const candidates = useMemo(() => entryMatchCandidates(item, entries, price, date), [item, entries, price, date]);
  const results = useMemo(() => (searching && query.trim() ? searchEntries(entries, query) : []), [searching, query, entries]);
  const linked = useMemo(() => itemsByEntry(items), [items]);

  // A lançamento picked from the search stays visible after the search closes.
  const pickedOutside = useMemo<EntryMatch | null>(() => {
    if (value.type !== 'entry' || candidates.some((c) => c.entry.id === value.id)) return null;
    const e = entries.find((x) => x.id === value.id);
    if (!e) return null;
    return { entry: e, kind: entryKind(e, purchasePlanIds(entries)), date: entryDate(e), amount: entryAmount(e), score: 0, reasons: [t('bshop.pickedInSearch')] };
  }, [value, candidates, entries]);

  const shown = pickedOutside ? [pickedOutside, ...candidates] : candidates;

  return (
    <div className="space-y-2">
      {shown.length === 0 && !searching && (
        <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
          {t('bshop.noSimilar')}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="space-y-1.5" role="radiogroup" aria-label={t('bshop.suggested')}>
          {shown.map((m) => (
            <MatchRow
              key={m.entry.id}
              m={m}
              selected={value.type === 'entry' && value.id === m.entry.id}
              alsoPays={(linked.get(m.entry.id) ?? []).filter((x) => x.id !== item.id).length}
              onSelect={() => onChange({ type: 'entry', id: m.entry.id })}
            />
          ))}
        </ul>
      )}

      {searching ? (
        <div className="space-y-1.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input autoFocus className={`${INPUT} pl-8`} placeholder={t('bshop.searchEntryPh')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {query.trim() && results.length === 0 && <p className="text-xs text-slate-400 dark:text-slate-500 px-1">{t('bshop.nothingFound')}</p>}
          <ul className="space-y-1.5 max-h-56 overflow-y-auto">
            {results.map((m) => (
              <MatchRow
                key={m.entry.id}
                m={m}
                selected={value.type === 'entry' && value.id === m.entry.id}
                alsoPays={(linked.get(m.entry.id) ?? []).filter((x) => x.id !== item.id).length}
                onSelect={() => { onChange({ type: 'entry', id: m.entry.id }); setSearching(false); setQuery(''); }}
              />
            ))}
          </ul>
        </div>
      ) : (
        <button type="button" onClick={() => setSearching(true)} className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline px-1">
          <Search size={13} /> {t('bshop.searchOther')}
        </button>
      )}

      {(allowNew || allowNone) && (
        <div className="grid gap-1.5 pt-1">
          {allowNew && (
            <ChoiceButton selected={value.type === 'new'} onClick={() => onChange({ type: 'new' })} icon={<PlusCircle size={15} className="text-emerald-600 dark:text-emerald-400" />}>
              <span className="font-medium">{t('bshop.logNew')}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('bshop.logNewHint')}</span>
            </ChoiceButton>
          )}
          {allowNone && (
            <ChoiceButton selected={value.type === 'none'} onClick={() => onChange({ type: 'none' })} icon={<Ban size={15} className="text-slate-400" />}>
              <span className="font-medium">{t('bshop.dontLink')}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('bshop.dontLinkHint')}</span>
            </ChoiceButton>
          )}
        </div>
      )}
    </div>
  );
}

function ChoiceButton({ selected, onClick, icon, children }: { selected: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex items-center gap-2 text-left text-sm rounded-xl border px-3 py-2 transition-colors text-slate-700 dark:text-slate-200 ${
        selected ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800'
      }`}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

function MatchRow({ m, selected, alsoPays, onSelect }: { m: EntryMatch; selected: boolean; alsoPays: number; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className={`w-full flex items-center gap-3 text-left rounded-xl border px-3 py-2 transition-colors ${
          selected ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800'
        }`}
      >
        <span className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${selected ? 'border-blue-600 bg-blue-600 shadow-[inset_0_0_0_2px_white] dark:shadow-[inset_0_0_0_2px_rgb(15,23,42)]' : 'border-slate-300 dark:border-slate-600'}`} />
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{m.entry.name}</span>
            {kindLabel(m.kind) && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${KIND_PILL[m.kind]}`}>{kindLabel(m.kind)}</span>}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
            {shortDate(m.date)}{m.reasons.length > 0 && ` · ${m.reasons.join(' · ')}`}
            {alsoPays > 0 && t('bshop.alsoPays', { count: alsoPays })}
          </span>
        </span>
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(m.amount)}</span>
      </button>
    </li>
  );
}
