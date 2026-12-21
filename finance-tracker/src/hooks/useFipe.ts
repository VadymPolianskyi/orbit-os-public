import { useEffect, useState } from 'react';
import type { Vehicle } from '../types';
import { cachedFipe, fetchFipe, fipePath, isFipeStale } from '../utils/fipe';

/** The vehicle's FIPE quote: cached first, refreshed in the background once a day. */
export function useFipe(vehicle: Vehicle) {
  const path = fipePath(vehicle);
  const [entry, setEntry] = useState(() => (path ? cachedFipe(path) : null));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    const current = cachedFipe(path);
    queueMicrotask(() => alive && setEntry(current));
    if (!isFipeStale(current)) return;
    fetchFipe(path)
      .then((next) => alive && setEntry(next))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [path]);

  return { quote: entry?.latest ?? null, history: entry?.history ?? [], failed };
}
