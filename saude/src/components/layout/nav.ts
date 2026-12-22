import { HeartPulse, MessageCircleQuestion, Pill, CalendarClock, FileHeart, PlusCircle, Settings } from 'lucide-react';
import { postToHub } from '../../bridge/orbitHub';
import type { StringKey } from '../../i18n';

export const NAV: { to: string; icon: typeof Pill; label: StringKey }[] = [
  { to: '/', icon: HeartPulse, label: 'nav.feel' },
  { to: '/perguntar', icon: MessageCircleQuestion, label: 'nav.ask' },
  { to: '/armario', icon: Pill, label: 'nav.cabinet' },
  { to: '/validade', icon: CalendarClock, label: 'nav.expiry' },
  { to: '/exames', icon: FileHeart, label: 'nav.records' },
  { to: '/adicionar', icon: PlusCircle, label: 'nav.add' },
  { to: '/ajustes', icon: Settings, label: 'nav.settings' },
];

export const isEmbedded = window.parent !== window;

/** Ask the hub to take the user back to its home (embedded only). */
export function goToOrbit() {
  if (isEmbedded) postToHub({ source: 'orbit-saude', type: 'orbit:navigate', path: '/' });
}

export function activeNav(pathname: string) {
  return NAV.find((n) => (n.to === '/' ? pathname === '/' || pathname.startsWith('/sintoma') : pathname.startsWith(n.to)));
}
