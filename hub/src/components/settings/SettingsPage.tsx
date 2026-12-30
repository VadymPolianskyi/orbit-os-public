import { Settings2 } from 'lucide-react';
import { LangSwitch } from '../../i18n/LangSwitch';
import { t } from '../../i18n';
import type { Theme } from '../../utils/theme';
import { Card } from '../home/Card';
import { BackupSettings } from './BackupSettings';
import { SECONDARY, TEXT } from './styles';

interface Props {
  theme: Theme;
  onToggleTheme: () => void;
}

/** The hub's own settings: language and theme for everyone, the backup for its owner. */
export function SettingsPage({ theme, onToggleTheme }: Props) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <h1 className="text-2xl font-bold tracking-tight text-slate-800 dark:text-slate-100">{t('settings.title')}</h1>
      <Card title={t('settings.general')} icon={<Settings2 size={18} />}>
        <div className="flex items-center justify-between gap-3">
          <span className={TEXT}>{t('account.language')}</span>
          <LangSwitch />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className={TEXT}>{t('settings.theme')}</span>
          <button type="button" onClick={onToggleTheme} className={SECONDARY}>
            {theme === 'dark' ? t('shell.themeLight') : t('shell.themeDark')}
          </button>
        </div>
      </Card>
      <BackupSettings />
    </div>
  );
}
