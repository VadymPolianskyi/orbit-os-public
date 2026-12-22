import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { MobileBar, MobileTabs } from './MobileNav';
import { ToastHost } from '../shared/ToastHost';
import { activeNav } from './nav';
import { useT } from '../../i18n';
import { useCabinet } from '../../store/cabinetStore';
import { PageSuspense } from '../../shell/PageSuspense';

export function Layout() {
  const { pathname } = useLocation();
  const { t } = useT();
  const offline = useCabinet((s) => s.offline);
  const loaded = useCabinet((s) => s.loaded);
  const hasData = useCabinet((s) => Boolean(s.data));

  useEffect(() => {
    const page = activeNav(pathname);
    document.title = page ? `${t(page.label)} · Saúde` : 'Saúde';
  }, [pathname, t]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-teal-500 focus:text-white focus:text-sm">
        {t('nav.skip')}
      </a>
      <Sidebar />
      <MobileBar />
      <main id="main" className="md:ml-16 nav:ml-56 min-w-0 px-4 pt-4 pb-28 md:p-6 lg:p-8 min-h-screen">
        {offline && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
            <WifiOff size={15} /> {t('alert.offline')}
          </div>
        )}
        {!loaded || !hasData ? (
          <div className="flex items-center justify-center py-32 text-sm text-slate-500 dark:text-slate-450">{loaded ? t('alert.offline') : t('general.loading')}</div>
        ) : (
          <PageSuspense>
            <div key={pathname} className="animate-page-in mx-auto max-w-5xl">
              <Outlet />
            </div>
          </PageSuspense>
        )}
      </main>
      <MobileTabs />
      <ToastHost />
    </div>
  );
}
