import { t } from '../../i18n';
interface Props {
  emoji: string;
  name: string;
  streakDays: number;
}

export function LinkedHabitBadge({ emoji, name, streakDays }: Props) {
  return (
    <span className="inline-flex items-center gap-1 text-xs bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-1 rounded-full">
      {emoji} {streakDays > 0 ? t('roadmap.streak', { count: streakDays }) : t('roadmap.noStreak')} · {name}
    </span>
  );
}
