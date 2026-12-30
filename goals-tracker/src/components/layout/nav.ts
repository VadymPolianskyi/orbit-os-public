import { Milestone, Flame, Sailboat, TrendingUp, Settings } from 'lucide-react';
import { postToHub } from '../../bridge/orbitHub';
import { useNavStore } from '../../store/navStore';
import { t } from '../../i18n';

// `label` is a getter so it reads the current language when rendered, never at module load.
export const NAV = [
  { to: '/', icon: Milestone, get label() { return t('layout.nav.roadmap'); } },
  { to: '/habits', icon: Flame, get label() { return t('layout.nav.habits'); } },
  { to: '/hobbies', icon: Sailboat, get label() { return t('layout.nav.hobbies'); } },
  { to: '/progress', icon: TrendingUp, get label() { return t('layout.nav.progress'); } },
  { to: '/settings', icon: Settings, get label() { return t('layout.nav.settings'); } },
] as const;

export const isEmbedded = window.parent !== window;

/** Ask the hub to take the user back to its home (embedded only). */
export function goToOrbit() {
  if (isEmbedded) {
    postToHub({ source: 'orbit-goals', type: 'orbit:navigate', path: '/' });
  }
}

/** "⌘K" on a Mac, "Ctrl K" elsewhere. */
export const SEARCH_SHORTCUT = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K'; // i18n-ignore — key names

/** "Roadmap" always leads to the roadmap itself, also from inside an open goal. */
export function leaveOpenGoal(to: string) {
  if (to === '/' && window.location.pathname === '/') useNavStore.getState().showOverview();
}
