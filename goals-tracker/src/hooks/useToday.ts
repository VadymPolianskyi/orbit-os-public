import { useEffect, useState } from 'react';
import { todayKey } from '../utils/habitStats';

/**
 * Today's date (YYYY-MM-DD) that re-renders at local midnight. Use it as the
 * date — and memo dependency — for anything "today"-scoped, otherwise a tab or
 * hub iframe left open overnight keeps showing yesterday's numbers.
 */
export function useToday(): string {
  const [day, setDay] = useState(todayKey);

  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 1, 0);
    const timer = setTimeout(() => setDay(todayKey()), midnight.getTime() - Date.now());
    // Timers are throttled/frozen while a laptop sleeps — re-check on wake.
    const onVisible = () => {
      if (document.visibilityState === 'visible') setDay(todayKey());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [day]);

  return day;
}
