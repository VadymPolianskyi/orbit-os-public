import { LogOut } from 'lucide-react';
import { AUTH_URL } from '../config';
import { useSignedInPerson } from '../hooks/useSignedInPerson';
import { LangSwitch } from '../i18n/LangSwitch';
import { t } from '../i18n';
import { clearSummaries } from '../utils/summaryCache';

const COLORS: Record<string, string> = { vadym: '#2563eb', joyce: '#db2777' };
const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Sign out, then come back to the hub after the next sign-in (not to a "logged in as" card). */
function logoutUrl(back: string = `${window.location.origin}/`): string {
  return `${AUTH_URL}/logout?${new URLSearchParams({ redirect_uri: back })}`;
}

export function AccountMenu({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const me = useSignedInPerson(fetchImpl);
  if (!me) return <LangSwitch className="ml-1" />;
  return (
    <div className="flex items-center gap-2 pl-2 ml-1 border-l border-slate-200 dark:border-slate-700" data-testid="account-menu">
      <LangSwitch />
      <span
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
        style={{ backgroundColor: COLORS[me.id] ?? '#64748b' }}
        title={me.name}
        aria-label={t('account.signedInAs', { name: me.name })}
      >
        {initials(me.name)}
      </span>
      <span className="hidden md:inline text-sm text-slate-700 dark:text-slate-200">{me.name.split(' ')[0]}</span>
      {AUTH_URL && (
        <a
          href={logoutUrl()}
          onClick={clearSummaries}
          title={t('account.signOut')}
          className="inline-flex items-center gap-1 p-2 text-sm text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
        >
          <LogOut size={15} /> <span className="hidden md:inline">{t('account.signOut')}</span>
        </a>
      )}
    </div>
  );
}
