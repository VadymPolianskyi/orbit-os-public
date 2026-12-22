import { Banknote, Bitcoin, CalendarClock, CircleDollarSign, Gem, HandCoins, Landmark, LayoutDashboard, Mountain, ScrollText, Settings, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import type { TKey } from '../../i18n';

/** Sidebar entries; also names the page in the menu bar. `labelKey` is read with t() when shown. */
export const NAV: { to: string; icon: typeof LayoutDashboard; labelKey: TKey }[] = [
  { to: '/', icon: LayoutDashboard, labelKey: 'layout.nav.dashboard' },
  { to: '/advisor', icon: Sparkles, labelKey: 'layout.nav.advisor' },
  { to: '/log', icon: ScrollText, labelKey: 'layout.nav.log' },
  { to: '/crypto', icon: Bitcoin, labelKey: 'layout.nav.crypto' },
  { to: '/stocks', icon: TrendingUp, labelKey: 'layout.nav.stocks' },
  { to: '/cash', icon: Banknote, labelKey: 'layout.nav.cash' },
  { to: '/metals', icon: Gem, labelKey: 'layout.nav.metals' },
  { to: '/land', icon: Mountain, labelKey: 'layout.nav.land' },
  { to: '/ua', icon: Landmark, labelKey: 'layout.nav.ua' },
  { to: '/debt', icon: HandCoins, labelKey: 'layout.nav.debt' },
  { to: '/dividends', icon: CircleDollarSign, labelKey: 'layout.nav.passiveIncome' },
  { to: '/income', icon: Wallet, labelKey: 'layout.nav.income' },
  { to: '/plan', icon: CalendarClock, labelKey: 'layout.nav.plan' },
  { to: '/settings', icon: Settings, labelKey: 'layout.nav.settings' },
];

/** The phone's bottom bar: the pages used most, with short labels. Everything else is under "More". */
export const TABS: { to: string; labelKey: TKey }[] = [
  { to: '/', labelKey: 'layout.nav.dashboard' },
  { to: '/log', labelKey: 'layout.tab.log' },
  { to: '/stocks', labelKey: 'layout.nav.stocks' },
  { to: '/crypto', labelKey: 'layout.nav.crypto' },
];

export function activeNav(pathname: string) {
  return NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));
}
