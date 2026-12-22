import { useEffect, useState } from 'react';
import { summariesBelongTo } from '../utils/summaryCache';

export interface HubPerson {
  id: string;
  name: string;
}

/**
 * Who is signed in, from the sync server (`/__sync/me`, same origin as the hub: Caddy and
 * the Vite dev proxy both route it). Each embedded app opens that person's own data, so
 * the summary cards already follow whoever this is.
 */
export function useSignedInPerson(fetchImpl: typeof fetch = fetch): HubPerson | null {
  const [me, setMe] = useState<HubPerson | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchImpl('/__sync/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: unknown) => {
        const b = body as Partial<HubPerson> | null;
        if (cancelled || !b || typeof b.id !== 'string' || typeof b.name !== 'string') return;
        summariesBelongTo(b.id);
        setMe({ id: b.id, name: b.name });
      })
      .catch(() => {
        /* no sync server (standalone dev): show nothing */
      });
    return () => {
      cancelled = true;
    };
  }, [fetchImpl]);
  return me;
}

