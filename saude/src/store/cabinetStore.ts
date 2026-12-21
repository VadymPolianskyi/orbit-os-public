// Cache of the server's state. The server owns the data; every mutation goes
// through the API and is followed by a refetch (the SSE stream also triggers
// refetches, so other tabs and the AI worker's results show up live).
// The last good snapshot is mirrored to localStorage so the app can still open
// read-only when the server is down.
import { create } from 'zustand';
import { api } from '../api/client';
import type { AiStatus, CabinetData } from '../types';

const SNAPSHOT_KEY = 'saude:snapshot';

interface StateResponse {
  rev: number;
  data: CabinetData;
  ai: AiStatus;
}

interface CabinetState {
  data: CabinetData | null;
  ai: AiStatus | null;
  loaded: boolean;
  offline: boolean;
  load: () => Promise<void>;
  /** Call the API, then refetch. Rethrows so callers can show the error. */
  mutate: <T = unknown>(method: string, path: string, body?: unknown) => Promise<T>;
}

function readSnapshot(): CabinetData | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as CabinetData) : null;
  } catch {
    return null;
  }
}

let loading: Promise<void> | null = null;

export const useCabinet = create<CabinetState>()((set, get) => ({
  data: null,
  ai: null,
  loaded: false,
  offline: false,
  load: () => {
    if (loading) return loading;
    loading = (async () => {
      try {
        const res = await api<StateResponse>('GET', '/state');
        set({ data: res.data, ai: res.ai, loaded: true, offline: false });
        try {
          localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(res.data));
        } catch {
          // storage full / disabled — the snapshot is only a convenience
        }
      } catch {
        const snap = get().data ?? readSnapshot();
        set({ data: snap, loaded: true, offline: true });
      } finally {
        loading = null;
      }
    })();
    return loading;
  },
  mutate: async (method, path, body) => {
    const result = await api(method, path, body);
    await get().load();
    return result as never;
  },
}));

/** Live updates: refetch whenever the server reports a write. Returns a disconnect fn. */
export function connectLive(): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  const es = new EventSource('/api/events');
  es.addEventListener('change', () => void useCabinet.getState().load());
  es.addEventListener('hello', () => void useCabinet.getState().load());
  return () => es.close();
}
