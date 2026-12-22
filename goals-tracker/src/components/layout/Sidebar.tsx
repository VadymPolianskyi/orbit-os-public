import { NavLink } from 'react-router-dom';
import { Milestone, Moon, Sun, ArrowLeft, Search } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useNavStore } from '../../store/navStore';
import { NAV, goToOrbit, isEmbedded, leaveOpenGoal, SEARCH_SHORTCUT } from './nav';
import { SyncStatusBadge } from '../../sync/SyncStatusBadge';
import { goalsSync, SYNC_ENABLED } from '../../sync/appSync';
import { t } from '../../i18n';
import { LangSwitch } from '../../i18n/LangSwitch';

/**
 * Desktop navigation: a full sidebar from 1024px with a mouse, a slim icon rail from 768px.
 * Below that the MobileBar / MobileTabs take over.
 */
export function Sidebar() {
  const { theme, toggle } = useTheme();
  const openPalette = useNavStore((s) => s.openPalette);

  return (
    <aside className="hidden md:flex fixed left-0 top-0 h-screen w-16 nav:w-56 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 flex-col z-30">
      {isEmbedded && (
        <button
          onClick={goToOrbit}
          title={t('layout.backToOrbit')}
          className="flex items-center justify-center nav:justify-start gap-1.5 px-4 py-2 text-xs text-slate-500 dark:text-slate-450 hover:text-violet-600 dark:hover:text-violet-400 border-b border-slate-100 dark:border-slate-800 transition-colors"
        >
          <ArrowLeft size={13} /> <span className="hidden nav:inline">Orbit</span>
        </button>
      )}
      <div className="flex items-center justify-center nav:justify-start gap-2 nav:px-5 py-5 border-b border-slate-100 dark:border-slate-800">
        <div className="w-8 h-8 bg-violet-500 rounded-lg flex items-center justify-center flex-shrink-0">
          <Milestone size={16} className="text-white" />
        </div>
        <span className="hidden nav:inline font-bold text-slate-800 dark:text-slate-100 text-sm">{t('layout.appName')}</span>
      </div>

      <div className="px-3 pt-4">
        <button
          onClick={openPalette}
          title={t('layout.searchShortcut', { shortcut: SEARCH_SHORTCUT })}
          className="w-full flex items-center justify-center nav:justify-start gap-2 px-3 py-2 rounded-xl text-sm text-slate-500 dark:text-slate-450 border border-slate-200 dark:border-slate-700 hover:border-violet-300 hover:dark:border-violet-500/50 hover:text-violet-600 hover:dark:text-violet-300 transition-colors"
        >
          <Search size={15} className="flex-shrink-0" />
          <span className="hidden nav:inline flex-1 text-left">{t('layout.searchDots')}</span>
          <kbd className="hidden nav:inline text-[10px] font-sans px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{SEARCH_SHORTCUT}</kbd>
        </button>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto scrollbar-thin" aria-label={t('layout.mainNav')}>
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={() => leaveOpenGoal(to)}
            title={label}
            className={({ isActive }) =>
              `relative flex items-center justify-center nav:justify-start gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 hover:text-slate-800 hover:dark:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {/* A bar on the active item slides in, so the eye can follow where you are. */}
                <span
                  aria-hidden
                  className={`absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-violet-500 transition-all duration-200 ${isActive ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-0'}`}
                />
                <Icon size={18} className="flex-shrink-0" />
                <span className="hidden nav:inline">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {SYNC_ENABLED && (
        <div className="hidden nav:block px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <SyncStatusBadge client={goalsSync} />
        </div>
      )}
      <div className="px-3 nav:px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-col nav:flex-row items-center justify-center nav:justify-between gap-2">
        <span className="hidden nav:inline text-xs text-slate-500 dark:text-slate-450">© 2026 {t('layout.appName')}</span>
        <div className="flex flex-col nav:flex-row items-center gap-1.5">
        <LangSwitch className="flex-col nav:flex-row" />
        <button
          onClick={toggle}
          title={theme === 'dark' ? t('layout.lightTheme') : t('layout.darkTheme')}
          aria-label={theme === 'dark' ? t('layout.toLight') : t('layout.toDark')}
          className="p-1.5 text-slate-500 dark:text-slate-450 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        </div>
      </div>
    </aside>
  );
}
