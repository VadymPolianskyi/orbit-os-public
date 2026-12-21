import { t } from '../i18n';
// Where "Back" on the asset page goes, and the scroll position to come back to.
// Session-scoped: it only has to survive in-app navigation and a reload.
const LAST_VIEW_KEY = 'investment-last-view';
const SCROLL_KEY = 'investment-scroll-positions';

/** Any page that isn't an asset detail page — the view an asset was opened from. */
export function isListView(pathname: string): boolean {
  return !pathname.startsWith('/asset/');
}

export function rememberLastView(pathAndSearch: string): void {
  try {
    sessionStorage.setItem(LAST_VIEW_KEY, pathAndSearch);
  } catch {
    // storage blocked — Back falls back to the class page
  }
}

export function lastView(): string | null {
  try {
    return sessionStorage.getItem(LAST_VIEW_KEY);
  } catch {
    return null;
  }
}

function readScrolls(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function saveScroll(locationKey: string, y: number): void {
  const all = readScrolls();
  all[locationKey] = y;
  // History entries only ever grow; keep the newest 50.
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete all[k];
  try {
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function savedScroll(locationKey: string): number | null {
  return readScrolls()[locationKey] ?? null;
}

/**
 * Label for a remembered view: "Stock · XP", "Passive income", … Pure, so the
 * asset page can name where Back goes without the source page passing it.
 */
export function viewLabel(pathAndSearch: string, walletName: (id: string) => string | undefined): string {
  const [path, search = ''] = pathAndSearch.split('?');
  const base: Record<string, string> = {
    '/': t('layout.nav.dashboard'),
    '/log': t('layout.nav.log'),
    '/crypto': t('layout.nav.crypto'),
    '/stocks': t('layout.nav.stocks'),
    '/cash': t('layout.nav.cash'),
    '/metals': t('layout.nav.metals'),
    '/land': t('layout.nav.land'),
    '/ua': t('layout.nav.ua'),
    '/debt': t('layout.nav.debt'),
    '/dividends': t('layout.nav.passiveIncome'),
    '/income': t('layout.nav.income'),
    '/plan': t('layout.nav.plan'),
    '/settings': t('layout.nav.settings'),
  };
  const label = base[path] ?? t('b-misc2.back');
  const wallet = new URLSearchParams(search).get('wallet');
  const name = wallet ? walletName(wallet) : undefined;
  return name ? `${label} · ${name}` : label;
}
