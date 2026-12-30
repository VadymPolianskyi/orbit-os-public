import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleUserRound, LogOut, Moon, RefreshCw, Settings, Sun } from 'lucide-react';
import { AUTH_URL } from '../config';
import { useSignedInPerson } from '../hooks/useSignedInPerson';
import { LangSwitch } from '../i18n/LangSwitch';
import { t } from '../i18n';
import type { Theme } from '../utils/theme';
import { clearSummaries } from '../utils/summaryCache';

const COLORS: Record<string, string> = { vadym: '#2563eb', joyce: '#db2777' };
const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Sign out, then come back to the hub after the next sign-in (not to a "logged in as" card). */
function logoutUrl(back: string = `${window.location.origin}/`): string {
  return `${AUTH_URL}/logout?${new URLSearchParams({ redirect_uri: back })}`;
}

interface Props {
  theme: Theme;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  /** The backup needs its owner: a dot on the settings button (and on the avatar on phones). */
  alert?: boolean;
  fetchImpl?: typeof fetch;
}

const ITEM =
  'flex w-full items-center gap-3 rounded-xl px-3 min-h-11 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors';
const ICON_BUTTON =
  'inline-flex items-center gap-1 p-2 text-sm text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors';

/**
 * Who is signed in, plus theme, language, refresh and sign-out. In one line where there is room
 * (xl); on phones and tablets behind the avatar, so the apps' icons get the whole bar.
 */
export function AccountMenu({ theme, onToggleTheme, onRefresh, onOpenSettings, alert = false, fetchImpl }: Props) {
  const me = useSignedInPerson(fetchImpl);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const themeLabel = theme === 'dark' ? t('shell.themeLight') : t('shell.themeDark');
  const ThemeIcon = theme === 'dark' ? Sun : Moon;
  const avatar = me ? (
    <span
      className="inline-flex h-8 w-8 xl:h-7 xl:w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
      style={{ backgroundColor: COLORS[me.id] ?? '#64748b' }}
      title={me.name}
      aria-label={t('account.signedInAs', { name: me.name })}
    >
      {initials(me.name)}
    </span>
  ) : (
    <CircleUserRound size={24} className="text-slate-500 dark:text-slate-400" />
  );

  const dot = alert && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900" />;
  const settingsLabel = alert ? t('settings.alert') : t('settings.title');

  return (
    <div className="flex-shrink-0">
      <div className="hidden xl:flex items-center gap-1">
        <button onClick={onToggleTheme} title={themeLabel} className={ICON_BUTTON}>
          <ThemeIcon size={16} />
        </button>
        <button onClick={onRefresh} title={t('shell.refresh')} className={ICON_BUTTON}>
          <RefreshCw size={16} />
        </button>
        <button onClick={onOpenSettings} title={settingsLabel} aria-label={settingsLabel} className={`relative ${ICON_BUTTON}`}>
          <Settings size={16} />
          {dot}
        </button>
        <LangSwitch className="ml-1" />
        {me && (
          <div className="flex items-center gap-2 pl-2 ml-1 border-l border-slate-200 dark:border-slate-700" data-testid="account-menu">
            {avatar}
            <span className="text-sm text-slate-700 dark:text-slate-200">{me.name.split(' ')[0]}</span>
            {AUTH_URL && (
              <a href={logoutUrl()} onClick={clearSummaries} title={t('account.signOut')} className={ICON_BUTTON}>
                <LogOut size={15} /> <span>{t('account.signOut')}</span>
              </a>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('account.menu')}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="xl:hidden relative flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {avatar}
        {dot}
      </button>
      {/* In <body>: the header's blur would otherwise trap a fixed element inside it. The full-screen
          layer also catches taps that would land in an app's iframe, which the hub never hears about. */}
      {open &&
        createPortal(
          <div className="xl:hidden fixed inset-0 z-30" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-label={t('account.menu')}
              onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-[4.25rem] w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-xl"
            >
              {me && <p className="px-3 pt-2 pb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{me.name}</p>}
              <div className="flex min-h-11 items-center justify-between px-3">
                <span className="text-sm text-slate-700 dark:text-slate-200">{t('account.language')}</span>
                <LangSwitch />
              </div>
              <button type="button" onClick={onToggleTheme} className={ITEM}>
                <ThemeIcon size={18} className="text-slate-400" /> {themeLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onRefresh();
                  setOpen(false);
                }}
                className={ITEM}
              >
                <RefreshCw size={18} className="text-slate-400" /> {t('shell.refresh')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  setOpen(false);
                }}
                className={ITEM}
              >
                <Settings size={18} className={alert ? 'text-red-500' : 'text-slate-400'} /> {settingsLabel}
              </button>
              {me && AUTH_URL && (
                <a href={logoutUrl()} onClick={clearSummaries} className={ITEM}>
                  <LogOut size={18} className="text-slate-400" /> {t('account.signOut')}
                </a>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
