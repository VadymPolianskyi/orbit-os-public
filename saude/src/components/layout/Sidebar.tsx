import { NavLink } from 'react-router-dom';
import { HeartPulse, Moon, Sun, ArrowLeft } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useT } from '../../i18n';
import { LangSwitch } from '../../i18n/LangSwitch';
import { useCabinet } from '../../store/cabinetStore';
import { NAV, goToOrbit, isEmbedded } from './nav';
import { useMemo } from 'react';
import { buildSummary } from '../../utils/summary';

/** Desktop navigation: full sidebar from 1024px with a mouse, icon rail from 768px. */
export function Sidebar() {
  const { theme, toggle } = useTheme();
  const { t } = useT();
  const data = useCabinet((s) => s.data);
  const summary = useMemo(() => (data ? buildSummary(data, new Date()) : null), [data]);
  const badges: Record<string, number> = {
    '/validade': summary?.expiredCount ?? 0,
    '/armario': summary?.needsReviewCount ?? 0,
  };

  return (
    <aside className="hidden md:flex fixed left-0 top-0 h-screen w-16 nav:w-56 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 flex-col z-30">
      {isEmbedded && (
        <button
          onClick={goToOrbit}
          title={t('nav.backToOrbit')}
          className="flex items-center justify-center nav:justify-start gap-1.5 px-4 py-2 text-xs text-slate-500 dark:text-slate-450 hover:text-teal-600 dark:hover:text-teal-400 border-b border-slate-100 dark:border-slate-800 transition-colors"
        >
          <ArrowLeft size={13} /> <span className="hidden nav:inline">{t('nav.back')}</span>
        </button>
      )}
      <div className="flex items-center justify-center nav:justify-start gap-2 nav:px-5 py-5 border-b border-slate-100 dark:border-slate-800">
        <div className="w-8 h-8 bg-gradient-to-br from-teal-400 to-teal-600 rounded-lg flex items-center justify-center flex-shrink-0 shadow-sm shadow-teal-500/30">
          <HeartPulse size={16} className="text-white" />
        </div>
        <span className="hidden nav:inline font-bold text-slate-800 dark:text-slate-100 text-sm">Saúde</span>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto scrollbar-thin" aria-label={t('nav.main')}>
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            title={t(label)}
            className={({ isActive }) =>
              `relative flex items-center justify-center nav:justify-start gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 hover:text-slate-800 hover:dark:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span aria-hidden className={`absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-teal-500 transition-all duration-200 ${isActive ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-0'}`} />
                <Icon size={18} className="flex-shrink-0" />
                <span className="hidden nav:inline flex-1">{t(label)}</span>
                {badges[to] > 0 && (
                  <span className={`absolute nav:static top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${to === '/validade' ? 'bg-red-500 text-white' : 'bg-amber-400 text-amber-950'}`}>
                    {badges[to]}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="px-3 nav:px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-col nav:flex-row items-center gap-2 justify-center nav:justify-between">
        <span className="hidden nav:inline text-xs text-slate-500 dark:text-slate-450">© 2026 Saúde</span>
        <LangSwitch className="flex-col nav:flex-row" />
        <button
          onClick={toggle}
          aria-label={theme === 'dark' ? t('nav.lightTheme') : t('nav.darkTheme')}
          className="p-1.5 text-slate-500 dark:text-slate-450 hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </aside>
  );
}
