import { ChefHat, Dumbbell, LayoutDashboard, Pill, Salad, Scale, Settings, Target, TrendingUp, UtensilsCrossed } from 'lucide-react';
import { t } from '../../i18n';

/** Sidebar entries; also names the page in the menu bar. */
export const NAV = [
  { to: '/', icon: LayoutDashboard, get label() { return t('layout.nav.today'); } },
  { to: '/food', icon: UtensilsCrossed, get label() { return t('layout.nav.food'); } },
  { to: '/coach', icon: Salad, get label() { return t('layout.nav.coach'); } },
  { to: '/recipes', icon: ChefHat, get label() { return t('layout.nav.recipes'); } },
  { to: '/workouts', icon: Dumbbell, get label() { return t('layout.nav.workouts'); } },
  { to: '/body', icon: Scale, get label() { return t('layout.nav.body'); } },
  { to: '/supplements', icon: Pill, get label() { return t('layout.nav.supplements'); } },
  { to: '/goals', icon: Target, get label() { return t('layout.nav.goals'); } },
  { to: '/progress', icon: TrendingUp, get label() { return t('layout.nav.progress'); } },
  { to: '/settings', icon: Settings, get label() { return t('layout.nav.settings'); } },
];

/** The phone's bottom bar: the pages used most, with short labels. Everything else is under "More". */
export const TABS: { to: string; label: string }[] = [
  { to: '/', get label() { return t('layout.nav.today'); } },
  { to: '/food', get label() { return t('layout.nav.foodShort'); } },
  { to: '/workouts', get label() { return t('layout.nav.workouts'); } },
  { to: '/body', get label() { return t('layout.nav.body'); } },
];

export function activeNav(pathname: string) {
  return NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));
}
