import { useEffect, useState } from 'react';

/** Current time, re-rendering every `ms` (for "next dose at…" countdowns and day rollover). */
export function useNow(ms = 30000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
