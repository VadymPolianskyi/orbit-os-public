import { NavLink, useLocation } from 'react-router-dom';
import {
  Dumbbell,
  Moon,
  Sun,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeft,
} from 'lucide-react';
import { NAV, activeNav } from './nav';
import { LangSwitch } from '../../i18n/LangSwitch';
import { useTheme } from '../../hooks/useTheme';
import { postToHub } from '../../bridge/orbitHub';
import { SyncStatusBadge } from '../../sync/SyncStatusBadge';
import { ViewSwitch } from '../../sync/ViewSwitch';
import { fitnessSync, SYNC_ENABLED } from '../../sync/appSync';
import { t } from '../../i18n';


const isEmbedded = window.parent !== window;

function goToOrbit() {
  if (isEmbedded) {
    postToHub({ source: 'orbit-fitness', type: 'orbit:navigate', path: '/' });
  }
}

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
      {isEmbedded && (
        <button
          onClick={goToOrbit}
          className="flex items-center gap-1.5 px-4 py-2 text-xs text-slate-400 dark:text-slate-500 hover:text-orange-600 dark:hover:text-orange-400 border-b border-slate-100 dark:border-slate-800 transition-colors"
        >
          <ArrowLeft size={11} /> Orbit
        </button>
      )}
      <div className="flex items-center gap-2 pl-5 pr-3 py-5 border-b border-slate-100 dark:border-slate-800">
        <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center">
          <Dumbbell size={16} className="text-white" />
        </div>
        <span className="flex-1 font-bold text-slate-800 dark:text-slate-100 text-sm">Fitness</span>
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
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto scrollbar-thin">
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={drawer ? onClose : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-orange-50 dark:bg-orange-400/10 text-orange-700 dark:text-orange-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 hover:text-slate-800 hover:dark:text-slate-100'
              }`
            }
          >
            <Icon size={17} />
            {label}
          </NavLink>
        ))}
      </nav>
      {SYNC_ENABLED && (
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <ViewSwitch />
          <SyncStatusBadge client={fitnessSync} />
        </div>
      )}
      <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <span className="text-xs text-slate-400 dark:text-slate-500">© 2026 Fitness</span>
        <div className="flex items-center gap-1">
        <LangSwitch />
        <button
          onClick={toggle}
          title={theme === 'dark' ? t('layout.light') : t('layout.dark')}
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
      <div className="w-7 h-7 bg-orange-500 rounded-lg flex items-center justify-center">
          <Dumbbell size={14} className="text-white" />
        </div>
      <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{current?.label ?? 'Fitness'}</span>
    </header>
  );
}
