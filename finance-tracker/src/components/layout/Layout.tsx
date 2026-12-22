import { Outlet } from 'react-router-dom';
import { MenuBar, Sidebar } from './Sidebar';
import { useSidebarLayout } from './sidebarLayout';
import { MobileTabs } from './MobileTabs';
import { DataGuardBanner } from '../backup/DataGuardBanner';
import { PageSuspense } from '../../shell/PageSuspense';

export function Layout() {
  const sidebar = useSidebarLayout('finance:sidebar');

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-800/50">
      <Sidebar
        mode={sidebar.showDocked ? 'docked' : 'drawer'}
        open={sidebar.drawerOpen}
        onClose={sidebar.closeDrawer}
        onUndock={sidebar.undock}
        onDock={sidebar.canDock ? sidebar.dock : undefined}
      />
      {/* min-w-0 is load-bearing: a flex item defaults to `min-width: auto`, so
          without it the column grows to fit its widest child instead of shrinking.
          A wide table (Poupança's month × wallet grid) then stretched the whole
          page sideways — dragging the header buttons and the goal cards off
          screen — and the table's own `overflow-x-auto` never engaged, because
          its parent had already made room. Now only the table scrolls. */}
      {/* --bar: height of the menu bar above the page, so a page's own sticky header stops under it. */}
      <div
        className={`flex-1 min-w-0 min-h-screen ${sidebar.showDocked ? 'ml-56' : ''}`}
        style={{ ['--bar' as string]: sidebar.showDocked ? '0px' : '3rem' }}
      >
        {!sidebar.showDocked && <MenuBar onMenu={sidebar.openDrawer} />}
        <main className="px-3 pt-3 pb-24 sm:p-6 md:pb-6 lg:p-8">
          <DataGuardBanner />
          <PageSuspense>
            <Outlet />
          </PageSuspense>
        </main>
      </div>
      {!sidebar.showDocked && <MobileTabs onMore={sidebar.openDrawer} />}
    </div>
  );
}
