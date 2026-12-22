import { useEffect, useState } from 'react';
import { loadMarketMood, type MarketMood } from '../utils/marketMood';

/** Fear & greed for crypto and stocks; null until the first answer. */
export function useMarketMood(): MarketMood | null {
  const [mood, setMood] = useState<MarketMood | null>(null);
  useEffect(() => {
    let alive = true;
    void loadMarketMood().then((m) => { if (alive) setMood(m); });
    return () => { alive = false; };
  }, []);
  return mood;
}
