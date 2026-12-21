import { useEffect, useMemo, useState } from 'react';
import { Compass, Heart, Loader2, Moon, Palette, Plus, Settings as SettingsIcon, Sparkles, Sun } from 'lucide-react';
import { useTheme } from './hooks/useTheme';
import type { Category, CitySourceStatus, DateRange, DismissReason, EventItem, EventStatus, ManualEventInput, MyEvent, Kind, PinnedCity } from './types';
import { api } from './api/client';
import { CityManager } from './components/CityManager';
import { Filters } from './components/Filters';
import { EventList } from './components/EventList';
import { SavedStats } from './components/SavedStats';
import { AddManualEventModal } from './components/AddManualEventModal';
import { SettingsModal } from './components/SettingsModal';
import { ForYou } from './components/ForYou';
import { EventDetailModal } from './components/EventDetailModal';
import { isWithinRange, DATE_RANGE_LABELS } from './utils/dateRange';
import { t } from './i18n';
import { LangSwitch } from './i18n/LangSwitch';
import { ACTIVITY_CATEGORIES, EVENT_CATEGORIES, categoryWithin } from './utils/categories';

type Tab = 'foryou' | 'events' | 'activities' | 'saved';
type SortMode = 'relevance' | 'date';

// "Salvos" mixes both kinds — group activity categories after event categories,
// each appearing once (both share the 'other' bucket).
const DATE_RANGE_KEY = 'event-scout:date-range';
const SORT_KEY = 'event-scout:sort';
const ALL_CATEGORIES_FOR_GROUPING = Array.from(new Set([...EVENT_CATEGORIES, ...ACTIVITY_CATEGORIES]));

function sortByDate(events: EventItem[]): EventItem[] {
  return [...events].sort((a, b) => {
    if (!a.startDate && !b.startDate) return 0;
    if (!a.startDate) return 1;
    if (!b.startDate) return -1;
    return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
  });
}

// Best match first (score is computed server-side from the learned taste);
// ties fall back to the earlier date.
function sortByRelevance(events: EventItem[]): EventItem[] {
  return sortByDate(events).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

function readStored<T extends string>(key: string, valid: readonly T[], fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (saved && (valid as readonly string[]).includes(saved)) return saved as T;
  } catch {
    // storage unavailable — fall back to the default
  }
  return fallback;
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not critical
  }
}

function useCategoryCounts(events: EventItem[], categories: Category[]) {
  return useMemo(() => {
    const acc: Partial<Record<Category, number>> = {};
    for (const e of events) {
      const c = categoryWithin(e.category, categories);
      acc[c] = (acc[c] ?? 0) + 1;
    }
    return acc;
  }, [events, categories]);
}

export function App() {
  const { theme, toggle: toggleTheme } = useTheme();
  const [tab, setTab] = useState<Tab>('foryou');
  const [sortMode, setSortModeState] = useState<SortMode>(() => readStored<SortMode>(SORT_KEY, ['relevance', 'date'], 'relevance'));
  function setSortMode(mode: SortMode) {
    setSortModeState(mode);
    writeStored(SORT_KEY, mode);
  }
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cities, setCities] = useState<PinnedCity[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [myEvents, setMyEvents] = useState<MyEvent[]>([]);
  const [selectedEventCategories, setSelectedEventCategories] = useState<Category[]>([]);
  const [selectedActivityCategories, setSelectedActivityCategories] = useState<Category[]>([]);
  // Default view is the next 30 days: research now runs one search per facet
  // (~100 events over ~8 weeks, see server/ai/geminiClient.js), and a 7-day
  // default hid most of them, reading as "the search found little". The
  // user's own choice is remembered. Pure client-side filtering over
  // already-fetched events — never triggers a new search.
  const [dateRange, setDateRangeState] = useState<DateRange>(() => {
    try {
      const saved = localStorage.getItem(DATE_RANGE_KEY);
      if (saved && saved in DATE_RANGE_LABELS) return saved as DateRange;
    } catch {
      // storage unavailable — fall back to the default
    }
    return 'month';
  });
  function setDateRange(range: DateRange) {
    setDateRangeState(range);
    try {
      localStorage.setItem(DATE_RANGE_KEY, range);
    } catch {
      // not critical
    }
  }
  const [researching, setResearching] = useState(false);
  const [sourceStatus, setSourceStatus] = useState<CitySourceStatus[]>([]);
  const [lastResearch, setLastResearch] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getCities(), api.getEvents(), api.getMyEvents()])
      .then(([c, e, m]) => {
        setCities(c);
        setEvents(e.events);
        setLastResearch(e.lastResearch);
        setMyEvents(m);
      })
      .catch((err: Error) => setError(t('app.err.load', { message: err.message })))
      .finally(() => setLoading(false));
  }, []);

  const statusById = useMemo(() => new Map(myEvents.map((e) => [e.id, e.status])), [myEvents]);
  const dismissedIds = useMemo(
    () => new Set(myEvents.filter((e) => e.status === 'dismissed').map((e) => e.id)),
    [myEvents]
  );
  const dateFiltered = useMemo(
    () => events.filter((e) => isWithinRange(e, dateRange) && !dismissedIds.has(e.id)),
    [events, dateRange, dismissedIds]
  );

  const byKind = useMemo(() => {
    const split: Record<Kind, EventItem[]> = { event: [], activity: [] };
    for (const e of dateFiltered) split[e.kind]?.push(e);
    return split;
  }, [dateFiltered]);

  const eventCounts = useCategoryCounts(byKind.event, EVENT_CATEGORIES);
  const activityCounts = useCategoryCounts(byKind.activity, ACTIVITY_CATEGORIES);

  const sortEvents = sortMode === 'relevance' ? sortByRelevance : sortByDate;

  const visibleEvents = useMemo(() => {
    const filtered = selectedEventCategories.length === 0
      ? byKind.event
      : byKind.event.filter((e) => selectedEventCategories.includes(categoryWithin(e.category, EVENT_CATEGORIES)));
    return sortEvents(filtered);
  }, [byKind.event, selectedEventCategories, sortEvents]);

  const visibleActivities = useMemo(() => {
    const filtered = selectedActivityCategories.length === 0
      ? byKind.activity
      : byKind.activity.filter((e) => selectedActivityCategories.includes(categoryWithin(e.category, ACTIVITY_CATEGORIES)));
    return sortEvents(filtered);
  }, [byKind.activity, selectedActivityCategories, sortEvents]);

  // "Para você" has its own horizon (next ~60 days), independent of the date filter.
  const forYouEvents = useMemo(() => events.filter((e) => !dismissedIds.has(e.id)), [events, dismissedIds]);

  // The modal shows the freshest copy (scores change after feedback).
  const openEvent = useMemo(
    () => (openEventId ? events.find((e) => e.id === openEventId) ?? myEvents.find((e) => e.id === openEventId) ?? null : null),
    [openEventId, events, myEvents]
  );

  const myEventsSorted = useMemo(() => sortByDate(myEvents), [myEvents]);

  // Every user action goes through this: a failed request shows the same
  // dismissable banner instead of an unhandled rejection and a click that
  // silently did nothing.
  async function withErrorBanner(what: string, action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(`${what}: ${(err as Error).message}`);
    }
  }

  function handleAddCity(city: PinnedCity) {
    return withErrorBanner(t('app.err.addCity'), async () => {
      setCities(await api.addCity(city));
    });
  }

  function handleRemoveCity(id: number) {
    return withErrorBanner(t('app.err.removeCity'), async () => {
      setCities(await api.removeCity(id));
      setEvents((prev) => prev.filter((e) => e.cityId !== id));
    });
  }

  async function handleResearch() {
    setResearching(true);
    setError(null);
    try {
      const result = await api.runResearch();
      setEvents(result.events);
      setSourceStatus(result.sourceStatus);
      setLastResearch(result.lastResearch);
    } catch (err) {
      setError(t('app.err.research', { message: (err as Error).message }));
    } finally {
      setResearching(false);
    }
  }

  // Every save/dismiss/status/rating is a learning signal on the server, which
  // re-scores everything — pull the new scores so the order updates right away.
  // Best effort: a failed refresh just leaves the previous order.
  function refreshScores() {
    api.getEvents().then((r) => setEvents(r.events)).catch(() => {});
  }

  function handleToggleSave(event: EventItem) {
    return withErrorBanner(t('app.err.save'), async () => {
      const status = statusById.get(event.id);
      if (status === 'interested') {
        setMyEvents(await api.removeMyEvent(event.id));
      } else if (status === undefined) {
        setMyEvents(await api.addMyEvent(event, 'interested'));
      }
      // status is 'going'/'visited' — heart is locked, no-op (shouldn't reach here)
      refreshScores();
    });
  }

  function handleDismiss(event: EventItem, reason?: DismissReason) {
    return withErrorBanner(t('app.err.dismiss'), async () => {
      const exists = statusById.get(event.id) !== undefined;
      setMyEvents(
        exists ? await api.updateMyEventStatus(event.id, 'dismissed', reason) : await api.addMyEvent(event, 'dismissed', reason)
      );
      if (openEventId === event.id) setOpenEventId(null);
      refreshScores();
    });
  }

  function handleChangeStatus(event: EventItem, status: EventStatus) {
    return withErrorBanner(t('app.err.status'), async () => {
      const exists = statusById.get(event.id) !== undefined;
      setMyEvents(exists ? await api.updateMyEventStatus(event.id, status) : await api.addMyEvent(event, status));
      refreshScores();
    });
  }

  function handleRate(event: EventItem, liked: boolean | null) {
    return withErrorBanner(t('app.err.rate'), async () => {
      setMyEvents(await api.rateMyEvent(event.id, liked));
      refreshScores();
    });
  }

  function handleDeleteMyEvent(event: EventItem) {
    return withErrorBanner(t('app.err.delete'), async () => {
      setMyEvents(await api.removeMyEvent(event.id));
    });
  }

  // Errors propagate to the modal, which shows them inline and stays open.
  async function handleAddManualEvent(input: ManualEventInput) {
    const created = await api.addManualEvent(input);
    setEvents((prev) => [created, ...prev]);
    setShowAddModal(false);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 dark:text-slate-500">
        <Loader2 size={22} className="animate-spin mr-2" /> {t('app.loading')}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-800/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Compass className="text-indigo-600 dark:text-indigo-400" /> Event Scout
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('app.subtitle')}</p>
          </div>
          {/* On a phone the tabs take their own row and scroll sideways; the buttons wrap under them. */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap max-w-full">
            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-1 max-w-full overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap">
              <button
                onClick={() => setTab('foryou')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'foryou' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
              >
                <Sparkles size={14} /> {t('app.tab.foryou')}
              </button>
              <button
                onClick={() => setTab('events')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'events' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
              >
                <Compass size={14} /> {t('app.tab.events')}
              </button>
              <button
                onClick={() => setTab('activities')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'activities' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
              >
                <Palette size={14} /> {t('app.tab.activities')}
              </button>
              <button
                onClick={() => setTab('saved')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'saved' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
              >
                <Heart size={14} /> {t('app.tab.saved')}
                {myEvents.length > 0 && <span className="bg-rose-100 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400 text-xs px-1.5 rounded-full">{myEvents.length}</span>}
              </button>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              <Plus size={14} /> {t('app.addEvent')}
            </button>
            <button
              onClick={() => setShowSettingsModal(true)}
              title={t('app.settings')}
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors"
            >
              <SettingsIcon size={16} />
            </button>
            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? t('app.themeLight') : t('app.themeDark')}
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <LangSwitch />
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-400/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200" aria-label={t('app.closeAlert')}>×</button>
          </div>
        )}

        {tab !== 'saved' && (
          <div className="mb-5 space-y-3">
            <CityManager
              cities={cities}
              onAddCity={handleAddCity}
              onRemoveCity={handleRemoveCity}
              onResearch={handleResearch}
              researching={researching}
              lastResearch={lastResearch}
              sourceStatus={sourceStatus}
            />
          </div>
        )}

        {tab === 'foryou' && (
          <ForYou
            events={forYouEvents}
            statusById={statusById}
            onToggleSave={handleToggleSave}
            onDismiss={handleDismiss}
            onOpen={(e) => setOpenEventId(e.id)}
            hasResearch={events.length > 0}
          />
        )}

        {tab === 'events' && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <Filters
                categories={EVENT_CATEGORIES}
                selectedCategories={selectedEventCategories}
                onToggleCategory={(c) => setSelectedEventCategories((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c])}
                onClearCategories={() => setSelectedEventCategories([])}
                dateRange={dateRange}
                onChangeDateRange={setDateRange}
                counts={eventCounts}
              />
            </div>

            <SortToggle value={sortMode} onChange={setSortMode} />
            <EventList
              events={visibleEvents}
              categories={EVENT_CATEGORIES}
              statusById={statusById}
              onToggleSave={handleToggleSave}
              onDismiss={handleDismiss}
              onOpen={(e) => setOpenEventId(e.id)}
              emptyIcon={events.length === 0 ? '🔍' : '🗓️'}
              emptyTitle={events.length === 0 ? t('app.empty.noSearch.title') : t('app.empty.nothing.title')}
              emptyDescription={
                events.length === 0
                  ? t('app.empty.noSearch.text')
                  : t('app.empty.events.text')
              }
            />
          </div>
        )}

        {tab === 'activities' && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
              <Filters
                categories={ACTIVITY_CATEGORIES}
                selectedCategories={selectedActivityCategories}
                onToggleCategory={(c) => setSelectedActivityCategories((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c])}
                onClearCategories={() => setSelectedActivityCategories([])}
                dateRange={dateRange}
                onChangeDateRange={setDateRange}
                counts={activityCounts}
              />
            </div>

            <SortToggle value={sortMode} onChange={setSortMode} />
            <EventList
              events={visibleActivities}
              categories={ACTIVITY_CATEGORIES}
              statusById={statusById}
              onToggleSave={handleToggleSave}
              onDismiss={handleDismiss}
              onOpen={(e) => setOpenEventId(e.id)}
              emptyIcon={events.length === 0 ? '🔍' : '🥾'}
              emptyTitle={events.length === 0 ? t('app.empty.noSearch.title') : t('app.empty.nothing.title')}
              emptyDescription={
                events.length === 0
                  ? t('app.empty.noSearch.text')
                  : t('app.empty.activities.text')
              }
            />
          </div>
        )}

        {tab === 'saved' && (
          <div>
            <SavedStats myEvents={myEvents} categories={ALL_CATEGORIES_FOR_GROUPING} />
            <EventList
              events={myEventsSorted}
              categories={ALL_CATEGORIES_FOR_GROUPING}
              statusById={statusById}
              onToggleSave={handleToggleSave}
              onDismiss={handleDismiss}
              onChangeStatus={handleChangeStatus}
              onDelete={handleDeleteMyEvent}
              onRate={handleRate}
              onOpen={(e) => setOpenEventId(e.id)}
              variant="mine"
              emptyIcon="💌"
              emptyTitle={t('app.empty.saved.title')}
              emptyDescription={t('app.empty.saved.text')}
            />
          </div>
        )}
      </div>

      {showAddModal && (
        <AddManualEventModal
          defaultCity={cities[0]}
          onAdd={handleAddManualEvent}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          onClose={() => {
            setShowSettingsModal(false);
            // Tag nudges / a learning reset change the scores.
            refreshScores();
          }}
        />
      )}

      {openEvent && (
        <EventDetailModal
          event={openEvent}
          status={statusById.get(openEvent.id)}
          onClose={() => setOpenEventId(null)}
          onToggleSave={() => handleToggleSave(openEvent)}
          onDismiss={(reason) => handleDismiss(openEvent, reason)}
        />
      )}
    </div>
  );
}

function SortToggle({ value, onChange }: { value: SortMode; onChange: (m: SortMode) => void }) {
  const options: { id: SortMode; label: string }[] = [
    { id: 'relevance', label: t('app.sort.relevance') },
    { id: 'date', label: t('app.sort.date') },
  ];
  return (
    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span>{t('app.sort')}</span>
      <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            aria-pressed={value === o.id}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${value === o.id ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
