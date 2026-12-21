import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Category, DismissReason, EventItem, EventStatus, MyEvent } from '../types';
import { CATEGORY_META, categoryLabel, categoryWithin } from '../utils/categories';
import { EventCard } from './EventCard';

interface Props {
  events: EventItem[];
  categories: Category[]; // grouping order — pass EVENT_CATEGORIES, ACTIVITY_CATEGORIES, or both
  statusById: Map<string, EventStatus>;
  onToggleSave: (event: EventItem) => void;
  onDismiss?: (event: EventItem, reason?: DismissReason) => void;
  onChangeStatus?: (event: EventItem, status: EventStatus) => void;
  onDelete?: (event: EventItem) => void;
  onRate?: (event: EventItem, liked: boolean | null) => void;
  onOpen?: (event: EventItem) => void;
  variant?: 'discover' | 'mine';
  emptyIcon: string;
  emptyTitle: string;
  emptyDescription: string;
}

// Large groups (e.g. dozens of exhibitions) start collapsed so a handful of
// rarer categories (shows, theater) aren't buried under them by default.
const COLLAPSE_THRESHOLD = 6;

function groupByCategory(events: EventItem[], categories: Category[]) {
  const byCat = new Map<Category, EventItem[]>();
  for (const e of events) {
    const category = categoryWithin(e.category, categories);
    if (!byCat.has(category)) byCat.set(category, []);
    byCat.get(category)!.push(e);
  }
  return categories.map((category) => ({ category, items: byCat.get(category) ?? [] })).filter((g) => g.items.length > 0);
}

type GridProps = Omit<Props, 'categories' | 'emptyIcon' | 'emptyTitle' | 'emptyDescription'>;

function CardGrid({ events, statusById, onToggleSave, onDismiss, onChangeStatus, onDelete, onRate, onOpen, variant }: GridProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {events.map((event) => (
        <EventCard
          key={event.id}
          event={event}
          status={statusById.get(event.id)}
          onToggleSave={() => onToggleSave(event)}
          rating={(event as Partial<MyEvent>).rating}
          onDismiss={onDismiss ? (reason) => onDismiss(event, reason) : undefined}
          onChangeStatus={onChangeStatus ? (status) => onChangeStatus(event, status) : undefined}
          onDelete={onDelete ? () => onDelete(event) : undefined}
          onRate={onRate ? (liked) => onRate(event, liked) : undefined}
          onOpen={onOpen ? () => onOpen(event) : undefined}
          variant={variant}
        />
      ))}
    </div>
  );
}

export function EventList({ events, categories, statusById, onToggleSave, onDismiss, onChangeStatus, onDelete, onRate, onOpen, variant = 'discover', emptyIcon, emptyTitle, emptyDescription }: Props) {
  const [overrides, setOverrides] = useState<Partial<Record<Category, boolean>>>({});

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-4">
        <div className="text-4xl mb-3">{emptyIcon}</div>
        <h3 className="text-slate-700 dark:text-slate-200 font-semibold">{emptyTitle}</h3>
        <p className="text-slate-400 dark:text-slate-500 text-sm mt-1 max-w-sm">{emptyDescription}</p>
      </div>
    );
  }

  const groups = groupByCategory(events, categories);
  const gridProps: GridProps = { events, statusById, onToggleSave, onDismiss, onChangeStatus, onDelete, onRate, onOpen, variant };

  // Only one category present (e.g. already filtered to just "Teatro") — a
  // group header would be redundant, show a plain grid.
  if (groups.length <= 1) {
    return <CardGrid {...gridProps} />;
  }

  function isExpanded(category: Category, count: number) {
    return overrides[category] ?? count <= COLLAPSE_THRESHOLD;
  }

  function toggle(category: Category, count: number) {
    setOverrides((prev) => ({ ...prev, [category]: !isExpanded(category, count) }));
  }

  return (
    <div className="space-y-4">
      {groups.map(({ category, items }) => {
        const meta = CATEGORY_META[category];
        const expanded = isExpanded(category, items.length);
        return (
          <div key={category}>
            <button
              onClick={() => toggle(category, items.length)}
              className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl mb-3 transition-colors hover:brightness-95"
              style={{ backgroundColor: meta.color + '12' }}
            >
              <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: meta.color }}>
                {meta.icon} {categoryLabel(category)}
                <span className="text-xs font-normal text-slate-400 dark:text-slate-500">{items.length}</span>
              </span>
              {expanded ? <ChevronUp size={16} className="text-slate-400 dark:text-slate-500" /> : <ChevronDown size={16} className="text-slate-400 dark:text-slate-500" />}
            </button>
            {expanded && <CardGrid {...gridProps} events={items} />}
          </div>
        );
      })}
    </div>
  );
}
