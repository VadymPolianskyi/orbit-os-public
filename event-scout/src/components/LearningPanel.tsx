import { useEffect, useState } from 'react';
import { Brain, Loader2, Minus, Plus, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { Profile, Tag } from '../types';
import { tagMeta } from '../utils/tags';
import { locale, t } from '../i18n';

// "O que aprendi sobre você" — makes the self-improving loop visible and
// steerable: the reflection summary (editable), the tag weights (nudgeable),
// how each search facet is performing, and a reset.
export function LearningPanel() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [likes, setLikes] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function apply(p: Profile) {
    setProfile(p);
    setLikes(p.learned.likes);
    setDislikes(p.learned.dislikes);
  }

  useEffect(() => {
    api.getProfile().then(apply).catch(() => setFailed(true));
  }, []);

  async function run(what: string, action: () => Promise<Profile>, done?: string) {
    setBusy(what);
    setMessage(null);
    try {
      apply(await action());
      if (done) setMessage(done);
    } catch (err) {
      const msg = (err as Error).message;
      setMessage(msg === 'GEMINI_NOT_CONFIGURED' ? t('learning.needKey') : t('learning.failed', { message: msg }));
    } finally {
      setBusy(null);
    }
  }

  // Tag weights move instantly on the server, so only the chip row updates.
  async function nudge(tag: Tag, delta: number) {
    try {
      setProfile(await api.nudgeTag(tag, delta));
    } catch {
      setMessage(t('learning.nudgeFailed'));
    }
  }

  if (failed) return <p className="text-xs text-slate-400 dark:text-slate-500">{t('learning.loadFailed')}</p>;
  if (!profile) return <p className="text-xs text-slate-400 dark:text-slate-500">{t('learning.loading')}</p>;

  const liked = profile.tagWeights.filter((t) => t.weight >= 0.8).slice(0, 12);
  const avoided = profile.tagWeights.filter((t) => t.weight <= -0.5).reverse();
  const untilReflection = Math.max(0, profile.reflectEvery - (profile.feedbackCount - profile.learned.feedbackCount));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Brain size={14} className="text-violet-500" /> {t('learning.title')}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {profile.feedbackCount === 0
            ? t('learning.nothingYet')
            : t('learning.signals', { count: profile.feedbackCount })}
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('learning.summary')}</label>
          <button
            onClick={() => run('reflect', api.reflectProfile, t('learning.summaryUpdated'))}
            disabled={!!busy || profile.feedbackCount === 0}
            className="flex items-center gap-1 text-xs text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-40 disabled:no-underline"
            title={profile.feedbackCount === 0 ? t('learning.needSignals') : t('learning.reflectHint')}
          >
            {busy === 'reflect' ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {t('learning.reflect')}
          </button>
        </div>
        <textarea
          value={likes}
          onChange={(e) => setLikes(e.target.value)}
          rows={2}
          placeholder={t('learning.likesPlaceholder')}
          aria-label={t('learning.likesLabel')}
          className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm resize-none dark:bg-slate-800 dark:text-slate-100"
        />
        <textarea
          value={dislikes}
          onChange={(e) => setDislikes(e.target.value)}
          rows={2}
          placeholder={t('learning.dislikesPlaceholder')}
          aria-label={t('learning.dislikesLabel')}
          className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm resize-none dark:bg-slate-800 dark:text-slate-100"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {profile.learned.updatedAt
              ? t('learning.updatedOn', { date: new Date(profile.learned.updatedAt).toLocaleDateString(locale()) })
              : t('learning.notSummarized')}
            {profile.feedbackCount > 0 && t('learning.nextSummary', { count: untilReflection })}
          </span>
          <button
            onClick={() => run('save', () => api.saveLearned(likes, dislikes), t('learning.saved'))}
            disabled={!!busy || (likes === profile.learned.likes && dislikes === profile.learned.dislikes)}
            className="text-xs px-3 py-1.5 rounded-lg bg-violet-600 text-white font-medium hover:bg-violet-700 disabled:opacity-40 transition-colors"
          >
            {t('learning.saveSummary')}
          </button>
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('learning.themes')}</p>
        <div className="flex flex-wrap gap-1.5">
          {[...liked, ...avoided].map((tw) => (
            <span
              key={tw.tag}
              className={`flex items-center gap-1 text-xs pl-2 pr-1 py-0.5 rounded-full ${
                tw.weight > 0
                  ? 'bg-indigo-50 dark:bg-indigo-400/10 text-indigo-700 dark:text-indigo-300'
                  : 'bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-300'
              }`}
              title={t('learning.weight', { weight: tw.weight })}
            >
              {tagMeta(tw.tag).icon} {tagMeta(tw.tag).label}
              <button aria-label={t('learning.less', { tag: tagMeta(tw.tag).label })} onClick={() => nudge(tw.tag, -1)} className="p-0.5 rounded-full hover:bg-black/10 hover:dark:bg-white/10">
                <Minus size={10} />
              </button>
              <button aria-label={t('learning.more', { tag: tagMeta(tw.tag).label })} onClick={() => nudge(tw.tag, 1)} className="p-0.5 rounded-full hover:bg-black/10 hover:dark:bg-white/10">
                <Plus size={10} />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('learning.facets')}</p>
        <div className="space-y-1">
          {profile.facets.map((f) => (
            <div key={f.id} className="flex items-center gap-2 text-xs">
              <span className="w-40 truncate text-slate-600 dark:text-slate-300">{f.label}</span>
              <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.round(f.utility * 100)}%` }} />
              </div>
              <span className="w-9 text-right tabular-nums text-slate-400 dark:text-slate-500">{Math.round(f.utility * 100)}%</span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t('learning.distance')} <strong>~{profile.distanceToleranceKm} km</strong> {t('learning.distanceFar')}
        {profile.memory.venues.length > 0 && <> {t('learning.venues', { venues: profile.memory.venues.join(', ') })}</>}
      </p>

      <div className="flex items-center justify-between gap-2 pt-1">
        {message ? <span className="text-xs text-slate-500 dark:text-slate-400">{message}</span> : <span />}
        <button
          onClick={() => {
            if (window.confirm(t('learning.resetConfirm'))) {
              run('reset', api.resetLearning, t('learning.resetDone'));
            }
          }}
          disabled={!!busy || (profile.feedbackCount === 0 && !profile.learned.likes && !profile.learned.dislikes)}
          className="text-xs text-slate-400 dark:text-slate-500 hover:text-rose-500 hover:dark:text-rose-400 disabled:opacity-40"
        >
          {t('learning.reset')}
        </button>
      </div>
    </div>
  );
}
