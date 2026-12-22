import { Outlet } from 'react-router-dom';
import { MenuBar, Sidebar } from './Sidebar';
import { useSidebarLayout } from './sidebarLayout';
import { MobileTabs } from './MobileTabs';
import { BackupGuardBanner } from './BackupGuardBanner';
import { NavMemory } from '../shared/NavMemory';
import { PageSuspense } from '../../shell/PageSuspense';

export function Layout() {
  const sidebar = useSidebarLayout('investment:sidebar');

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-800/50">
      <NavMemory />
      <Sidebar
        mode={sidebar.showDocked ? 'docked' : 'drawer'}
        open={sidebar.drawerOpen}
        onClose={sidebar.closeDrawer}
        onUndock={sidebar.undock}
        onDock={sidebar.canDock ? sidebar.dock : undefined}
      />
      {/* min-w-0: without it a wide table widens the whole column instead of scrolling itself. */}
      {/* --bar: height of the menu bar above the page, so a page's own sticky header stops under it. */}
      <div
        className={`flex-1 min-w-0 min-h-screen ${sidebar.showDocked ? 'ml-56' : ''}`}
        style={{ ['--bar' as string]: sidebar.showDocked ? '0px' : '3rem' }}
      >
        {!sidebar.showDocked && <MenuBar onMenu={sidebar.openDrawer} />}
        <main className="px-3 pt-3 pb-24 sm:p-6 md:pb-6 lg:p-8">
          <BackupGuardBanner />
          <PageSuspense>
            <Outlet />
          </PageSuspense>
        </main>
      </div>
      {!sidebar.showDocked && <MobileTabs onMore={sidebar.openDrawer} />}
    </div>
  );
}
