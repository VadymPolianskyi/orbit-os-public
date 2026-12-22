import { Gauge } from 'lucide-react';
import { moodAgo, moodBand, type MarketMood, type MoodBand, type MoodPoint } from '../../utils/marketMood';
import { t } from '../../i18n';

const TEXT: Record<MoodBand, string> = {
  extremeFear: 'text-red-600 dark:text-red-400',
  fear: 'text-orange-600 dark:text-orange-400',
  neutral: 'text-slate-600 dark:text-slate-300',
  greed: 'text-lime-600 dark:text-lime-400',
  extremeGreed: 'text-emerald-600 dark:text-emerald-400',
};

function Mood({ name, points, note }: { name: string; points: MoodPoint[]; note: string }) {
  const now = points[points.length - 1]?.value;
  if (now === undefined) {
    return (
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{name}</p>
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-2">{t('advisor.mood.unavailable')}</p>
      </div>
    );
  }
  const band = moodBand(now);
  const ago = [
    { label: t('advisor.mood.week'), value: moodAgo(points, 7) },
    { label: t('advisor.mood.month'), value: moodAgo(points, 30) },
  ];
  return (
    <div>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{name}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className={`text-3xl font-bold tabular-nums ${TEXT[band]}`}>{now}</span>
        <span className={`text-sm font-medium ${TEXT[band]}`}>{t(`advisor.band.${band}`)}</span>
      </p>
      <div
        role="img"
        aria-label={t('advisor.mood.aria', { name, value: now })}
        className="relative h-2 rounded-full mt-2 bg-gradient-to-r from-red-400 via-slate-300 to-emerald-400 dark:from-red-500 dark:via-slate-600 dark:to-emerald-500"
      >
        <span className="absolute -top-1 w-1.5 h-4 -ml-[3px] rounded-full bg-slate-800 dark:bg-white ring-2 ring-white dark:ring-slate-900" style={{ left: `${now}%` }} />
      </div>
      <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">
        {ago.filter((a) => a.value !== null).map((a) => `${a.label}: ${a.value}`).join(' · ')}
      </p>
      <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{note}</p>
    </div>
  );
}

export function MarketMoodCard({ mood }: { mood: MarketMood | null }) {
  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
        <Gauge size={16} className="text-blue-500 dark:text-blue-400" />
        {t('advisor.mood.title')}
      </h2>
      {mood === null ? (
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-3">{t('advisor.mood.loading')}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-4">
          <Mood name={t('labels.class.Crypto')} points={mood.crypto} note={t('advisor.mood.cryptoNote')} />
          <Mood name={t('advisor.mood.stocks')} points={mood.stocks} note={t('advisor.mood.stocksNote')} />
        </div>
      )}
    </section>
  );
}
