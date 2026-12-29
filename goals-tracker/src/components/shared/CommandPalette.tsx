import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search } from 'lucide-react';
import { useDialog } from './useDialog';
import { useNavStore } from '../../store/navStore';
import { useHabitStore } from '../../store/habitStore';
import { useHobbyStore } from '../../store/hobbyStore';
import { useRoadmapData } from '../../hooks/useRoadmapData';
import { buildSearchIndex, scoreMatch, searchEntries, type SearchEntry } from '../../utils/search';
import { NAV } from '../layout/nav';
import { t, type TKey } from '../../i18n';

const KIND_LABEL: Record<string, TKey> = { goal: 'shared.kind.goal', subgoal: 'shared.kind.subgoal', task: 'shared.kind.task', habit: 'shared.kind.habit', hobby: 'shared.kind.hobby', page: 'shared.kind.page' };

type Result = SearchEntry | { key: string; kind: 'page'; id: string; title: string; context: string; icon: string };

/** ⌘K / Ctrl+K / "/" from anywhere: jump to any goal, sub-goal, task, habit or page. */
export function CommandPalette() {
  const open = useNavStore((s) => s.paletteOpen);
  const openPalette = useNavStore((s) => s.openPalette);
  const closePalette = useNavStore((s) => s.closePalette);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = (e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (useNavStore.getState().paletteOpen) closePalette();
        else openPalette();
      } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        openPalette();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openPalette, closePalette]);

  return open ? <PaletteDialog onClose={closePalette} /> : null;
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const roadmap = useRoadmapData();
  const habits = useHabitStore((s) => s.habits);
  const hobbies = useHobbyStore((s) => s.hobbies);
  const { setView, setPathId, setFocusId, setSelectedId } = useNavStore.getState();
  const panelRef = useDialog(onClose);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const index = useMemo(() => buildSearchIndex(roadmap, habits, hobbies), [roadmap, habits, hobbies]);
  const results = useMemo<Result[]>(() => {
    const pages: Result[] = NAV.filter((n) => query.trim() !== '' && scoreMatch(query, n.label) > 0).map((n) => ({
      key: `p:${n.to}`,
      kind: 'page',
      id: n.to,
      title: n.label,
      context: '',
      icon: '→',
    }));
    return [...pages, ...searchEntries(index, query)];
  }, [index, query]);

  const current = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  function choose(r: Result) {
    onClose();
    if (r.kind === 'page') return void navigate(r.id);
    if (r.kind === 'habit') return void navigate('/habits');
    if (r.kind === 'hobby') return void navigate('/hobbies', { state: { hobbyId: r.id } });
    const entry = r as SearchEntry;
    const goal = roadmap.find((g) => g.id === entry.goalId);
    setView('map');
    if (goal?.pathId) setPathId(goal.pathId);
    setSelectedId(entry.goalId ?? null);
    setFocusId(entry.kind === 'goal' ? null : (entry.focusId ?? null));
    navigate('/');
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(Math.min(current + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(Math.max(current - 1, 0));
    } else if (e.key === 'Enter' && results[current]) {
      e.preventDefault();
      choose(results[current]);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[65] flex items-start justify-center pt-[10vh] px-4 bg-black/45 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('layout.search')}
        tabIndex={-1}
        className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-dialog-in outline-none"
      >
        <div className="flex items-center gap-3 px-4 border-b border-slate-100 dark:border-slate-800">
          <Search size={17} className="text-slate-500 dark:text-slate-450 flex-shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
            placeholder={t('shared.palette.placeholder')}
            className="flex-1 py-4 bg-transparent text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-450 outline-none"
          />
          <kbd className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{t('shared.palette.esc')}</kbd>
        </div>
        <ul ref={listRef} id={listId} role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-450">{t('shared.palette.noMatch', { query })}</li>}
          {results.map((r, i) => (
            <li
              key={r.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              onMouseMove={() => setActive(i)}
              onClick={() => choose(r)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer ${i === current ? 'bg-violet-50 dark:bg-violet-400/10' : ''}`}
            >
              <span className="w-6 text-center text-base flex-shrink-0">{r.icon}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-slate-800 dark:text-slate-100 truncate">{r.title}</span>
                {r.context && <span className="block text-xs text-slate-500 dark:text-slate-450 truncate">{r.context}</span>}
              </span>
              <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-450 flex-shrink-0">{t(KIND_LABEL[r.kind])}</span>
              {i === current && <CornerDownLeft size={13} className="text-violet-500 flex-shrink-0" />}
            </li>
          ))}
        </ul>
        <div className="hidden sm:flex items-center gap-4 px-4 py-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-450">
          <span>{t('shared.palette.navigate')}</span>
          <span>{t('shared.palette.open')}</span>
          <span>{t('shared.palette.close')}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
