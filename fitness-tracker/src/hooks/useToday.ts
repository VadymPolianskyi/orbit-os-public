import { useEffect, useState } from 'react';
import { today } from '../utils/dates';

/**
 * Today's date (YYYY-MM-DD) that re-renders at local midnight. Use it as the
 * date — and memo dependency — for anything "today"-scoped, otherwise a tab or
 * hub iframe left open overnight keeps showing yesterday's numbers.
 */
export function useToday(): string {
  const [day, setDay] = useState(today);

  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 1, 0);
    const timer = setTimeout(() => setDay(today()), midnight.getTime() - Date.now());
    // Timers are throttled/frozen while a laptop sleeps — re-check on wake.
    const onVisible = () => {
      if (document.visibilityState === 'visible') setDay(today());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [day]);

  return day;
}
