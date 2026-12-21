import { useEffect, useMemo } from 'react';
import { useCabinet } from '../store/cabinetStore';
import { useNow } from '../hooks/useNow';
import { buildSummary, attentionCount } from '../utils/summary';
import { postToHub } from './orbitHub';

/** Pushes the dashboard summary and the attention badge count to the hub. */
export function SaudeBridge() {
  const data = useCabinet((s) => s.data);
  const now = useNow(60000);
  const day = now.toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summary = useMemo(() => (data ? buildSummary(data, now) : null), [data, day]);
  const key = summary ? JSON.stringify(summary) : '';

  useEffect(() => {
    if (window.parent === window || !summary) return;
    postToHub({ source: 'orbit-saude', type: 'summary', payload: summary });
    postToHub({ source: 'orbit-saude', type: 'orbit:attention', pending: attentionCount(summary) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return null;
}
