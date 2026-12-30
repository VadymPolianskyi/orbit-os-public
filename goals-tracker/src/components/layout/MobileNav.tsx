import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeft, Milestone, Moon, Search, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useNavStore } from '../../store/navStore';
import { NAV, goToOrbit, isEmbedded, leaveOpenGoal } from './nav';
import { t } from '../../i18n';
import { LangSwitch } from '../../i18n/LangSwitch';

/** Phone top bar: where you are, search, theme. Hidden from 768px, where the sidebar takes over. */
export function MobileBar() {
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  const openPalette = useNavStore((s) => s.openPalette);
  const current = NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));

  return (
    <header className="md:hidden sticky top-0 z-30 flex items-center gap-2 h-14 px-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-100 dark:border-slate-800">
      {isEmbedded && (
        <button onClick={goToOrbit} aria-label={t('layout.backToOrbit')} className="p-2 -ml-1 rounded-lg text-slate-500 dark:text-slate-450">
          <ArrowLeft size={18} />
        </button>
      )}
      <div className="w-7 h-7 bg-violet-500 rounded-lg flex items-center justify-center flex-shrink-0">
        <Milestone size={14} className="text-white" />
      </div>
      <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{current?.label ?? t('layout.appName')}</span>
      <button onClick={openPalette} aria-label={t('layout.search')} className="p-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors">
        <Search size={18} />
      </button>
      <LangSwitch />
      <button
        onClick={toggle}
        aria-label={theme === 'dark' ? t('layout.toLight') : t('layout.toDark')}
        className="p-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
    </header>
  );
}

/** Phone bottom tab bar — the thumb-reach version of the sidebar. */
export function MobileTabs() {
  return (
    <nav
      aria-label={t('layout.mainNav')}
      className="md:hidden fixed bottom-0 inset-x-0 z-30 flex bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-100 dark:border-slate-800 pb-safe"
    >
      {NAV.map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={() => leaveOpenGoal(to)}
          className={({ isActive }) =>
            `flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10px] min-[420px]:text-[11px] font-medium transition-colors ${
              isActive ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-450'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className={`px-4 py-1 rounded-full transition-colors ${isActive ? 'bg-violet-50 dark:bg-violet-400/10' : ''}`}>
                <Icon size={19} />
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
