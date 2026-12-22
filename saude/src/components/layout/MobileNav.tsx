import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeft, HeartPulse, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useT } from '../../i18n';
import { LangSwitch } from '../../i18n/LangSwitch';
import { NAV, activeNav, goToOrbit, isEmbedded } from './nav';

export function MobileBar() {
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  const { t } = useT();
  const current = activeNav(pathname);
  return (
    <header className="md:hidden sticky top-0 z-30 flex items-center gap-2 h-14 px-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-100 dark:border-slate-800">
      {isEmbedded && (
        <button onClick={goToOrbit} aria-label={t('nav.backToOrbit')} className="p-2 -ml-1 rounded-lg text-slate-500 dark:text-slate-450">
          <ArrowLeft size={18} />
        </button>
      )}
      <div className="w-7 h-7 bg-gradient-to-br from-teal-400 to-teal-600 rounded-lg flex items-center justify-center flex-shrink-0">
        <HeartPulse size={14} className="text-white" />
      </div>
      <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100 text-sm truncate">{current ? t(current.label) : 'Saúde'}</span>
      <LangSwitch />
      <button onClick={toggle} aria-label={theme === 'dark' ? t('nav.lightTheme') : t('nav.darkTheme')} className="p-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800">
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
    </header>
  );
}

export function MobileTabs() {
  const { t } = useT();
  return (
    <nav aria-label={t('nav.main')} className="md:hidden fixed bottom-0 inset-x-0 z-30 flex bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-100 dark:border-slate-800">
      {NAV.filter((n) => n.to !== '/ajustes' && n.to !== '/perguntar').map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) => `flex-1 flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10px] font-medium transition-colors ${isActive ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-450'}`}
        >
          {({ isActive }) => (
            <>
              <span className={`px-3 py-1 rounded-full transition-colors ${isActive ? 'bg-teal-50 dark:bg-teal-400/10' : ''}`}>
                <Icon size={19} />
              </span>
              <span className="truncate max-w-full px-0.5">{t(label)}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
