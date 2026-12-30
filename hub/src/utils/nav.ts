import type { AppId } from '../types';
import { t, type TKey } from '../i18n';

export type View = 'dashboard' | 'settings' | AppId;

const NAV_LABEL: Record<View, TKey> = {
  dashboard: 'nav.dashboard',
  goals: 'nav.goals',
  finance: 'nav.finance',
  investment: 'nav.investment',
  events: 'nav.events',
  fitness: 'nav.fitness',
  saude: 'nav.saude',
  settings: 'settings.title',
};

/** A nav item's (and its app's) name in the current language. Call while rendering. */
export function navLabel(view: View): string {
  return t(NAV_LABEL[view]);
}
