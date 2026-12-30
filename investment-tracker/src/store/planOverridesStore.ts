import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { readJSON } from '../utils/localJson';

/** What the person typed on the Plan page instead of the wallet's own figures. */
export interface PlanOverrides {
  monthly?: number;
  years?: number;
  ratePct?: number;
  target?: number;
}

interface PlanOverridesState {
  /** `<wallet scope>|<currency>` → the typed figures. */
  byPlan: Record<string, PlanOverrides>;
  setOverride: (planKey: string, patch: PlanOverrides) => void;
  reset: (planKey: string) => void;
}

export const usePlanOverridesStore = create<PlanOverridesState>()(
  persist(
    (set) => ({
      byPlan: {},
      setOverride: (planKey, patch) =>
        set((s) => ({ byPlan: { ...s.byPlan, [planKey]: { ...s.byPlan[planKey], ...patch } } })),
      reset: (planKey) =>
        set((s) => {
          const next = { ...s.byPlan };
          delete next[planKey];
          return { byPlan: next };
        }),
    }),
    { name: 'investment-plan-overrides', version: 1 },
  ),
);

export const OLD_PLAN_KEY = 'investment-wallet-plan';
const DONE = 'investment-wallet-plan:moved';

/**
 * Until 2026-12 these figures were only in the browser they were typed in, so in no backup. Hands
 * them over once per browser, and only for plans nobody has figures for yet: what is already on the
 * server wins. The old copy is left where it is. Call it only when the server's data has loaded.
 */
export function adoptOldPlans(): void {
  if (localStorage.getItem(DONE)) return;
  const old = readJSON<unknown>(OLD_PLAN_KEY, null);
  const { byPlan } = usePlanOverridesStore.getState();
  if (old && typeof old === 'object' && !Array.isArray(old)) {
    const missing = Object.entries(old as Record<string, PlanOverrides>).filter(([k, v]) => !(k in byPlan) && v && typeof v === 'object');
    if (missing.length) usePlanOverridesStore.setState({ byPlan: { ...byPlan, ...Object.fromEntries(missing) } });
  }
  localStorage.setItem(DONE, '1');
}
