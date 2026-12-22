import { NavLink, useLocation } from 'react-router-dom';
import {
  DollarSign,
  Moon,
  Sun,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { NAV, NAV_GROUPS, activeNav } from './nav';
import { useTheme } from '../../hooks/useTheme';
import { BackupStatusBadge } from '../backup/BackupStatusBadge';
import { SyncStatusBadge } from '../../sync/SyncStatusBadge';
import { financeSync, SYNC_ENABLED } from '../../sync/appSync';
import { t } from '../../i18n';
import { LangSwitch } from '../../i18n/LangSwitch';


export type SidebarMode = 'docked' | 'drawer';

interface SidebarProps {
  /** docked: always on screen. drawer: slides over the page, behind the menu button. */
  mode: SidebarMode;
  /** Drawer only: whether it is showing. */
  open: boolean;
  onClose: () => void;
  /** Docked only: hide it behind the menu button. */
  onUndock: () => void;
  /** Drawer only, and only where there is room: pin it back as a docked sidebar. */
  onDock?: () => void;
}

const iconBtn =
  'p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors';

export function Sidebar({ mode, open, onClose, onUndock, onDock }: SidebarProps) {
  const { theme, toggle } = useTheme();
  const drawer = mode === 'drawer';
  const hidden = drawer && !open;

  return (
    <>
      {drawer && open && <div aria-hidden className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />}
      <aside
        aria-hidden={hidden || undefined}
        // `invisible` once slid away, so its links can't be tabbed to; visibility is
        // transitioned too, so it only flips after the slide-out has finished.
        style={drawer ? { transition: 'transform 200ms ease, visibility 200ms' } : undefined}
        className={`fixed left-0 top-0 h-screen w-56 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 flex flex-col ${
          drawer ? `z-50 shadow-2xl ${open ? 'translate-x-0' : '-translate-x-full invisible'}` : 'z-30'
        }`}
      >
      <div className="flex items-center gap-2 pl-5 pr-3 py-5 border-b border-slate-100 dark:border-slate-800">
        <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
          <DollarSign size={16} className="text-white" />
        </div>
        <span className="flex-1 font-bold text-slate-800 dark:text-slate-100 text-sm">Finança</span>
        {drawer ? (
          <>
            {onDock && (
              <button onClick={onDock} title={t('layout.pin')} aria-label={t('layout.pin')} className={iconBtn}>
                <PanelLeftOpen size={16} />
              </button>
            )}
            <button onClick={onClose} title={t('layout.closeMenu')} aria-label={t('layout.closeMenu')} className={iconBtn}>
              <X size={16} />
            </button>
          </>
        ) : (
          <button onClick={onUndock} title={t('layout.hideMenu')} aria-label={t('layout.hideMenu')} className={iconBtn}>
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>
      <nav className="flex-1 px-3 py-3 overflow-y-auto scrollbar-thin">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="mb-3">
            <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t(group.label)}
            </div>
            <div className="space-y-0.5">
              {NAV.filter((n) => n.group === group.id).map(({ to, icon: Icon, label, featured }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={drawer ? onClose : undefined}
                  className={({ isActive }) =>
                    featured
                      ? `my-1 flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] font-semibold shadow-sm transition-colors ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-blue-600/30'
                            : 'bg-blue-50 dark:bg-blue-400/15 text-blue-700 dark:text-blue-300 ring-1 ring-blue-200 dark:ring-blue-400/30 hover:bg-blue-100 hover:dark:bg-blue-400/25'
                        }`
                      : `flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-blue-50 dark:bg-blue-400/10 text-blue-700 dark:text-blue-400'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 hover:text-slate-800 hover:dark:text-slate-100'
                        }`
                  }
                >
                  <Icon size={featured ? 19 : 17} />
                  {t(label)}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      {SYNC_ENABLED && (
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <SyncStatusBadge client={financeSync} />
        </div>
      )}
      <BackupStatusBadge />
      <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <span className="text-xs text-slate-400 dark:text-slate-500">© 2026 Finança</span>
        <div className="flex items-center gap-2">
        <LangSwitch />
        <button
          onClick={toggle}
          title={theme === 'dark' ? t('layout.lightTheme') : t('layout.darkTheme')}
          aria-label={theme === 'dark' ? t('layout.lightTheme') : t('layout.darkTheme')}
          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors"
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        </div>
      </div>
    </aside>
    </>
  );
}

/** The bar above the page while the sidebar is a drawer: the button that brings it back. */
export function MenuBar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const current = activeNav(pathname);
  return (
    <header className="sticky top-0 z-[35] flex items-center gap-2 h-12 px-4 md:px-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-100 dark:border-slate-800">
      <button
        onClick={onMenu}
        aria-label={t('layout.openMenu')}
        title={t('layout.openMenu')}
        className="hidden md:block p-2.5 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
      >
        <Menu size={20} />
      </button>
      <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
          <DollarSign size={14} className="text-white" />
        </div>
      <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{current ? t(current.label) : 'Finança'}</span>
    </header>
  );
}
