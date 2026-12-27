import type { TKey } from '../../i18n';
import { BarChart3, CalendarDays, ListOrdered, Car, Landmark, LayoutDashboard, PiggyBank, Receipt, Repeat, ShoppingCart, Tags, Wallet, HandCoins, Sparkles, Target, Milestone } from 'lucide-react';

/** Sidebar groups, so a dozen pages read as four jobs instead of one long list. */
export type NavGroup = 'daily' | 'plan' | 'wealth' | 'setup';
export const NAV_GROUPS: { id: NavGroup; label: TKey }[] = [
  { id: 'daily', label: 'layout.group.daily' },
  { id: 'plan', label: 'layout.group.plan' },
  { id: 'wealth', label: 'layout.group.wealth' },
  { id: 'setup', label: 'layout.group.setup' },
];

/**
 * Sidebar entries; also names the page in the menu bar. `label` is a dictionary key: render it with t().
 * `featured` gets a stronger look in the sidebar: the Orçamento is where most of the work happens.
 * "Extrato" and "Gastos avulsos" are one page now (/spending, with an Avulsos/Tudo switch); /extrato redirects.
 */
export const NAV: { to: string; icon: typeof Wallet; label: TKey; group: NavGroup; featured?: boolean }[] = [
  { to: '/', icon: LayoutDashboard, label: 'layout.nav.dashboard', group: 'daily' },
  { to: '/budget', icon: CalendarDays, label: 'layout.nav.budget', group: 'daily', featured: true },
  { to: '/spending', icon: ListOrdered, label: 'layout.nav.spending', group: 'daily' },
  { to: '/advisor', icon: Sparkles, label: 'layout.nav.advisor', group: 'daily' },
  { to: '/shopping', icon: ShoppingCart, label: 'layout.nav.shopping', group: 'daily' },
  { to: '/plan', icon: Target, label: 'layout.nav.plan', group: 'plan' },
  { to: '/projects', icon: Milestone, label: 'layout.nav.projects', group: 'plan' },
  { to: '/payments', icon: Repeat, label: 'layout.nav.payments', group: 'plan' },
  { to: '/debts', icon: Landmark, label: 'layout.nav.debts', group: 'plan' },
  { to: '/taxes', icon: Receipt, label: 'layout.nav.taxes', group: 'plan' },
  { to: '/garage', icon: Car, label: 'layout.nav.garage', group: 'plan' },
  { to: '/savings', icon: PiggyBank, label: 'layout.nav.savings', group: 'wealth' },
  { to: '/wallet', icon: HandCoins, label: 'layout.nav.wallet', group: 'wealth' },
  { to: '/insights', icon: BarChart3, label: 'layout.nav.insights', group: 'wealth' },
  { to: '/categories', icon: Tags, label: 'layout.nav.categories', group: 'setup' },
];

/** The phone's bottom bar: the pages used most, with short labels. Everything else is under "Mais". */
export const TABS: { to: string; label: TKey }[] = [
  { to: '/', label: 'layout.tab.home' },
  { to: '/budget', label: 'layout.nav.budget' },
  { to: '/spending', label: 'layout.tab.spendingShort' },
  { to: '/savings', label: 'layout.nav.savings' },
];

export function activeNav(pathname: string) {
  if (pathname.startsWith('/extrato')) return NAV.find((n) => n.to === '/spending');
  return NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));
}
