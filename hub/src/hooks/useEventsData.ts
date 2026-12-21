import { useEffect, useState } from 'react';
import { EVENTS_API_URL } from '../config';
import type { EventsSummary } from '../types';
import { deriveEventsSummary, type RawEvent, type RawMyEvent } from '../utils/eventsSummary';

const EMPTY: EventsSummary = {
  loaded: false,
  error: null,
  totalFound: 0,
  savedCount: 0,
  upcomingSaved: [],
  lastResearch: null,
};

export function useEventsData(refreshKey: number) {
  const [summary, setSummary] = useState<EventsSummary>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`${EVENTS_API_URL}/api/events`).then((res) => {
        if (!res.ok) throw new Error(`Event Scout respondeu ${res.status}`);
        return res.json() as Promise<{ events: RawEvent[]; lastResearch: string | null }>;
      }),
      fetch(`${EVENTS_API_URL}/api/my-events`).then((res) => {
        if (!res.ok) throw new Error(`Event Scout respondeu ${res.status}`);
        return res.json() as Promise<RawMyEvent[]>;
      }),
    ])
      .then(([eventsRes, myEvents]) => {
        if (cancelled) return;
        setSummary(deriveEventsSummary(eventsRes, myEvents, Date.now()));
      })
      .catch((err) => {
        if (!cancelled) setSummary({ ...EMPTY, loaded: true, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return summary;
}
