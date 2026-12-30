import type { AppId } from '../types';
import { isTrustedOrigin } from './origin';
import { APP_SOURCES } from './routes';

// Pure decision logic for Shell()'s single relay listener (src/App.tsx):
// given one incoming postMessage, decide what the hub should do with it.
// Shell executes the returned actions (posting into iframes, navigating,
// updating its caches/state) — keeping this side-effect free lets every
// message family be tested without real iframes.
//
// Theme (orbit:theme), route memory (orbit:route) and dashboard summaries
// (summary) are consumed by their own listeners (useTheme, routes.ts,
// use*Bridge) and produce no relay actions here.

export interface RelayCache {
  incomeHistory: unknown; // last finance → investment income-history message
  savingsContributions: unknown; // last investment → finance savings-contributions message
  bodyProfile: unknown; // last fitness → saude body-profile message
  financeBills: unknown; // last finance → goals finance-bills message
}

export type RelayAction =
  | { kind: 'forward'; to: AppId; message: unknown }
  | { kind: 'navigate'; path: string }
  | { kind: 'cache-income'; message: unknown }
  | { kind: 'cache-savings'; message: unknown }
  | { kind: 'cache-body-profile'; message: unknown }
  | { kind: 'cache-finance-bills'; message: unknown }
  | { kind: 'attention'; app: AppId; pending: number };

// Sources allowed to jump the hub's own router ("back to Orbit" buttons).
const NAVIGATE_SOURCES = ['orbit-investment', 'orbit-fitness', 'orbit-goals', 'orbit-saude'];

// Every app's orbit-* source, plus finance-tracker's second source string
// (it uses 'finance-tracker' for its data messages — see root CLAUDE.md §4).
const SOURCE_TO_APP: Record<string, AppId> = {
  ...(Object.fromEntries(Object.entries(APP_SOURCES).map(([app, source]) => [source, app as AppId])) as Record<string, AppId>),
  'finance-tracker': 'finance',
};

export function routeMessage(data: unknown, origin: string, cache: RelayCache): RelayAction[] {
  if (!isTrustedOrigin(origin)) return [];
  if (!data || typeof data !== 'object') return [];
  const msg = data as { source?: unknown; type?: unknown; path?: unknown; pending?: unknown };
  const { source, type } = msg;

  // Finance → Investment: full salary history, cached so a later
  // request-income-data can be answered without waking Finance.
  if (source === 'finance-tracker' && type === 'income-history') {
    return [
      { kind: 'cache-income', message: data },
      { kind: 'forward', to: 'investment', message: data },
    ];
  }
  if (source === 'orbit-investment' && type === 'request-income-data') {
    if (cache.incomeHistory) return [{ kind: 'forward', to: 'investment', message: cache.incomeHistory }];
    // Finance might not have broadcast yet — ask it
    return [{ kind: 'forward', to: 'finance', message: { source: 'orbit-hub', type: 'request-income-data' } }];
  }
  if (typeof source === 'string' && NAVIGATE_SOURCES.includes(source) && type === 'orbit:navigate') {
    return [{ kind: 'navigate', path: typeof msg.path === 'string' ? msg.path : '/' }];
  }
  if (source === 'finance-tracker' && type === 'salary-receipt') {
    return [{ kind: 'forward', to: 'investment', message: data }];
  }
  // Investment → Finance: what actually got saved each month, so Finance's
  // savings plan can be shown against reality. Cached and replayed on
  // request because iframe load order isn't guaranteed — Finance can ask
  // before Investment has pushed.
  if (source === 'orbit-investment' && type === 'savings-contributions') {
    return [
      { kind: 'cache-savings', message: data },
      { kind: 'forward', to: 'finance', message: data },
    ];
  }
  if (source === 'finance-tracker' && type === 'request-savings-data') {
    if (cache.savingsContributions) return [{ kind: 'forward', to: 'finance', message: cache.savingsContributions }];
    return [{ kind: 'forward', to: 'investment', message: { source: 'orbit-hub', type: 'request-savings-data' } }];
  }
  // Fitness → Saúde: latest weight/body fat + height/birth year/gender, which
  // Saúde needs for dose personalisation. Same cache-and-replay shape as
  // income-history — Saúde asks on mount, possibly before Fitness has pushed.
  if (source === 'orbit-fitness' && type === 'body-profile') {
    return [
      { kind: 'cache-body-profile', message: data },
      { kind: 'forward', to: 'saude', message: data },
    ];
  }
  if (source === 'orbit-saude' && type === 'request-body-profile') {
    if (cache.bodyProfile) return [{ kind: 'forward', to: 'saude', message: cache.bodyProfile }];
    return [{ kind: 'forward', to: 'fitness', message: { source: 'orbit-hub', type: 'request-body-profile' } }];
  }
  // Finance → Goals: the recurring payments a hobby's cost can be paid by. Goals asks on mount;
  // its changes (hobby-bill) go to Finance, which owns them and confirms each (hobby-bill-done).
  if (source === 'finance-tracker' && type === 'finance-bills') {
    return [
      { kind: 'cache-finance-bills', message: data },
      { kind: 'forward', to: 'goals', message: data },
    ];
  }
  if (source === 'orbit-goals' && type === 'request-finance-bills') {
    if (cache.financeBills) return [{ kind: 'forward', to: 'goals', message: cache.financeBills }];
    return [{ kind: 'forward', to: 'finance', message: { source: 'orbit-hub', type: 'request-finance-bills' } }];
  }
  if (source === 'orbit-goals' && type === 'hobby-bill') return [{ kind: 'forward', to: 'finance', message: data }];
  if (source === 'finance-tracker' && type === 'hobby-bill-done') return [{ kind: 'forward', to: 'goals', message: data }];
  // Any embedded app flagging that it needs the user (e.g. investment's
  // salary receipts waiting on wallet setup while its iframe is hidden) —
  // Shell shows a count badge on that app's nav item while pending > 0.
  if (type === 'orbit:attention' && typeof source === 'string' && SOURCE_TO_APP[source]) {
    const pending = typeof msg.pending === 'number' && Number.isFinite(msg.pending) ? Math.max(0, Math.floor(msg.pending)) : null;
    if (pending === null) return [];
    return [{ kind: 'attention', app: SOURCE_TO_APP[source], pending }];
  }
  return [];
}
