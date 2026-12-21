import { NavLink, useLocation } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import { NAV, TABS, activeNav } from './nav';
import { t } from '../../i18n';

/**
 * Phones (below 768px): a bottom tab bar, like Saúde's. The pages used most are one tap away;
 * "More" opens the full menu (the drawer), and lights up when the page shown is one of those.
 */
export function MobileTabs({ onMore }: { onMore: () => void }) {
  const { pathname } = useLocation();
  const current = activeNav(pathname);
  const onMorePage = !!current && !TABS.some((tab) => tab.to === current.to);
  const tab = (active: boolean) =>
    `flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10px] font-medium transition-colors ${
      active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
    }`;
  const pill = (active: boolean) => `px-3 py-1 rounded-full transition-colors ${active ? 'bg-emerald-50 dark:bg-emerald-400/10' : ''}`;

  return (
    <nav
      aria-label={t('layout.mainNav')}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 flex bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-100 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map(({ to, labelKey }) => {
        const Icon = NAV.find((n) => n.to === to)!.icon;
        return (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => tab(isActive)}>
            {({ isActive }) => (
              <>
                <span className={pill(isActive)}>
                  <Icon size={19} />
                </span>
                <span className="truncate max-w-full px-0.5">{t(labelKey)}</span>
              </>
            )}
          </NavLink>
        );
      })}
      <button onClick={onMore} className={tab(onMorePage)} aria-label={t('layout.openMenu')}>
        <span className={pill(onMorePage)}>
          <MoreHorizontal size={19} />
        </span>
        <span className="truncate max-w-full px-0.5">{onMorePage ? t(current!.labelKey) : t('layout.tab.more')}</span>
      </button>
    </nav>
  );
}
