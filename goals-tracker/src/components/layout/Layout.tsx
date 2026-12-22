import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { MobileBar, MobileTabs } from './MobileNav';
import { ToastHost } from '../shared/ToastHost';
import { CommandPalette } from '../shared/CommandPalette';
import { CompletionWatcher } from '../shared/CompletionWatcher';
import { NAV } from './nav';
import { t } from '../../i18n';
import { PageSuspense } from '../../shell/PageSuspense';

export function Layout() {
  const { pathname } = useLocation();

  // Tab title follows the page, so several tabs (or the history list) stay tellable apart.
  useEffect(() => {
    const page = NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));
    document.title = page ? `${page.label} · ${t('layout.appName')}` : t('layout.appName');
  }, [pathname]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-violet-500 focus:text-white focus:text-sm"
      >
        {t('layout.skip')}
      </a>
      <Sidebar />
      <MobileBar />
      <main id="main" className="md:ml-16 nav:ml-56 min-w-0 px-4 pt-4 pb-28 md:p-6 lg:p-8 min-h-screen">
        {/* Re-keyed per route so every page fades/slides in instead of snapping. */}
        <PageSuspense>
          <div key={pathname} className="animate-page-in">
            <Outlet />
          </div>
        </PageSuspense>
      </main>
      <MobileTabs />
      <ToastHost />
      <CommandPalette />
      <CompletionWatcher />
    </div>
  );
}
