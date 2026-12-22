import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Salad } from 'lucide-react';
import { useCoach } from '../../hooks/useCoach';
import { t } from '../../i18n';

/** Today page: the portion changes in one line, with the way to the reasons. */
export function CoachStrip() {
  const { advice } = useCoach();
  const changes = advice?.portions.filter((p) => p.change !== 'ok') ?? [];
  if (changes.length === 0) return null;
  return (
    <Link to="/coach" className="block bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors">
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        <Salad size={16} className="text-orange-500" /> {t('coach.strip')}
      </span>
      <span className="flex flex-wrap gap-2 mt-2">
        {changes.map((p) => (
          <span
            key={p.group}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${p.change === 'up' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-400'}`}
          >
            {p.change === 'up' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
            {t(`coach.group.${p.group}`)} {p.change === 'up' ? '+' : '−'}{Math.abs(p.target - p.now)}g
          </span>
        ))}
      </span>
    </Link>
  );
}
