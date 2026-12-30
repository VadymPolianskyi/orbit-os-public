import { useEffect, useRef, useState } from 'react';
import { Zap, Trash2, Download, Upload } from 'lucide-react';
import { useBodyStore } from '../store/bodyStore';
import { useFoodStore } from '../store/foodStore';
import { useWorkoutStore } from '../store/workoutStore';
import { useSupplementStore } from '../store/supplementStore';
import { useGoalStore } from '../store/goalStore';
import { useRecipeStore } from '../store/recipeStore';
import { useWorkoutSyncStore } from '../store/workoutSyncStore';
import { exportFullBackup, importFullBackup } from '../store/backup';
import { countPhotos } from '../utils/photoLibrary';
import { backupCounts, describeBackup, readBackupFile, validateBackup } from '../utils/exportImport';
import type { BackupSections } from '../utils/exportImport';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { WORKOUT_SYNC_SERVER_URL } from '../hooks/useWorkoutSync';
import { ACTIVITY_LEVELS, BODY_GOALS, calcAge, calcBMR, calcTDEE, recommendedCalories, recommendedProteinG } from '../utils/healthMetrics';
import { goalAt } from '../utils/goalTargets';
import { today, formatDate } from '../utils/dates';
import { t, locale } from '../i18n';
import type { BodyGoal, Gender, ActivityLevel, GoalTarget } from '../types';

function calcRecommended(
  heightCm: number,
  birthYear: number,
  gender: Gender,
  weightKg: number,
  activity: ActivityLevel,
  goal: BodyGoal,
) {
  const bmr = calcBMR(weightKg, heightCm, calcAge(birthYear), gender);
  const tdee = calcTDEE(bmr, activity);
  return {
    calories: Math.round(recommendedCalories(tdee, goal)),
    protein: Math.round(recommendedProteinG(weightKg, goal)),
  };
}

const INPUT_CLS = 'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500';

export function Settings() {
  const { profile, updateProfile } = useBodyStore();
  const bodyEntries = useBodyStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const setGoalTarget = useBodyStore((s) => s.setGoalTarget);
  const deleteGoalTarget = useBodyStore((s) => s.deleteGoalTarget);

  const [name, setName] = useState(profile.name ?? '');
  const [height, setHeight] = useState(String(profile.height || ''));
  const [birthYear, setBirthYear] = useState(String(profile.birthYear ?? ''));
  const [gender, setGender] = useState<Gender | undefined>(profile.gender);
  const [bodyGoal, setBodyGoal] = useState<BodyGoal | undefined>(profile.bodyGoal);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | undefined>(profile.activityLevel);
  const currentGoal = goalTargets.length > 0 ? goalAt(goalTargets, today()) : null;
  const [calorieGoal, setCalorieGoal] = useState(String(currentGoal?.calorieGoal ?? ''));
  const [proteinGoal, setProteinGoal] = useState(String(currentGoal?.proteinGoal ?? ''));
  const [goalEffectiveDate, setGoalEffectiveDate] = useState(today());
  const [calcResult, setCalcResult] = useState<{ calories: number; protein: number; weight: number } | null>(null);
  const [saved, setSaved] = useState(false);

  const syncStatus = useWorkoutSyncStore((s) => s.status);
  const lastSyncedAt = useWorkoutSyncStore((s) => s.lastSyncedAt);

  const foodCount = useFoodStore((s) => s.entries.length);
  const workoutCount = useWorkoutStore((s) => s.sessions.length);
  const suppCount = useSupplementStore((s) => s.entries.length);
  const goalCount = useGoalStore((s) => s.goals.length);
  const bodyCount = useBodyStore((s) => s.entries.length);
  const recipeCount = useRecipeStore((s) => s.recipes.length);

  const [photoCount, setPhotoCount] = useState<number | null>(null);
  const [confirmGoalTarget, setConfirmGoalTarget] = useState<GoalTarget | null>(null);
  const [pendingImport, setPendingImport] = useState<BackupSections | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // Some photos may still be only in this browser, outside the store: ask the library.
  useEffect(() => {
    let active = true;
    countPhotos().then(
      (n) => { if (active) setPhotoCount(n); },
      () => { if (active) setPhotoCount(null); },
    );
    return () => { active = false; };
  }, []);

  // Latest weight from body entries (computed outside selector — Zustand v5 rule)
  const latestWeight = bodyEntries
    .filter((e) => e.weight != null)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.weight ?? null;

  const canCalc = height && birthYear && gender && bodyGoal && bodyGoal !== 'other' && activityLevel;

  function handleCalc() {
    if (!canCalc) return;
    const w = latestWeight ?? 75;
    const result = calcRecommended(
      Number(height), Number(birthYear), gender!, w, activityLevel!, bodyGoal as Exclude<BodyGoal, 'other'>,
    );
    setCalcResult({ ...result, weight: w });
    setCalorieGoal(String(result.calories));
    setProteinGoal(String(result.protein));
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    updateProfile({
      name: name.trim() || undefined,
      height: height ? Number(height) : 0,
      birthYear: birthYear ? Number(birthYear) : undefined,
      gender,
      bodyGoal,
      activityLevel,
    });
    // Upserts an entry effective from goalEffectiveDate onward — days before it
    // keep whatever goal was already in effect, so past tracking isn't rewritten.
    setGoalTarget(goalEffectiveDate, {
      calorieGoal: calorieGoal ? Number(calorieGoal) : undefined,
      proteinGoal: proteinGoal ? Number(proteinGoal) : undefined,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  const errorText = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  async function handleExport() {
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const data = await exportFullBackup();
      setBackupStatus({ kind: 'success', text: t('settings.exported', { counts: backupCounts(data).join(', ') }) });
    } catch (err) {
      setBackupStatus({ kind: 'error', text: t('settings.exportFailed', { reason: errorText(err, t('settings.cannotReadData')) }) });
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // lets the same file be picked again after a fix
    if (!file) return;
    setBackupStatus(null);
    try {
      const result = validateBackup(await readBackupFile(file));
      if (result.ok) setPendingImport(result.data);
      else setBackupStatus({ kind: 'error', text: result.error });
    } catch (err) {
      setBackupStatus({ kind: 'error', text: errorText(err, t('settings.cannotReadFile')) });
    }
  }

  async function handleConfirmImport() {
    const data = pendingImport;
    if (!data) return;
    setPendingImport(null);
    setBackupBusy(true);
    try {
      await importFullBackup(data);
      // The profile form holds its own copy of the fields — reload it from the
      // restored profile, or the next "Save profile" would overwrite the import.
      const restored = useBodyStore.getState();
      const goal = restored.goalTargets.length > 0 ? goalAt(restored.goalTargets, today()) : null;
      setName(restored.profile.name ?? '');
      setHeight(String(restored.profile.height || ''));
      setBirthYear(String(restored.profile.birthYear ?? ''));
      setGender(restored.profile.gender);
      setBodyGoal(restored.profile.bodyGoal);
      setActivityLevel(restored.profile.activityLevel);
      setCalorieGoal(String(goal?.calorieGoal ?? ''));
      setProteinGoal(String(goal?.proteinGoal ?? ''));
      setCalcResult(null);
      setPhotoCount(data.photos.length);
      setBackupStatus({ kind: 'success', text: t('settings.restored', { counts: backupCounts(data).join(', ') }) });
    } catch (err) {
      setBackupStatus({
        kind: 'error',
        text: t('settings.importFailed', { reason: errorText(err, t('settings.cannotWritePhotos')) }),
      });
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('settings.title')}</h1>

      {/* Profile */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-5">{t('settings.profile')}</h2>
        <form onSubmit={handleSave} className="space-y-5">

          {/* Name */}
          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.name')}</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('settings.namePlaceholder')} className={INPUT_CLS} />
          </label>

          {/* Height + Birth year */}
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.height')}</span>
              <input type="number" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="175" min={50} className={INPUT_CLS} />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.birthYear')}</span>
              <input type="number" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder="1990" min={1900} max={new Date().getFullYear()} className={INPUT_CLS} />
            </label>
          </div>

          {/* Gender */}
          <div>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 block">{t('settings.gender')}</span>
            <div className="flex gap-2">
              {(['male', 'female'] as Gender[]).map((g) => (
                <button key={g} type="button" onClick={() => setGender(g)}
                  className={`flex-1 py-2 text-sm font-medium rounded-lg border capitalize transition-colors ${
                    gender === g ? 'bg-orange-500 border-orange-500 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500/50'
                  }`}>
                  {g === 'male' ? t('settings.male') : t('settings.female')}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('settings.bodyGoal')}</h3>

            {/* Goal selector */}
            <div className="grid grid-cols-2 gap-2">
              {BODY_GOALS.map(({ value, label, hint }) => (
                <button key={value} type="button" onClick={() => setBodyGoal(value)}
                  className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                    bodyGoal === value ? 'bg-orange-500 border-orange-500 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500/50'
                  }`}>
                  <p className="text-sm font-medium">{label}</p>
                  <p className={`text-xs mt-0.5 ${bodyGoal === value ? 'text-orange-100' : 'text-slate-400 dark:text-slate-500'}`}>{hint}</p>
                </button>
              ))}
            </div>

            {/* Activity level */}
            <div>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 block">{t('settings.activityLevel')}</span>
              <div className="flex flex-wrap gap-1.5">
                {ACTIVITY_LEVELS.map(({ value, label }) => (
                  <button key={value} type="button" onClick={() => setActivityLevel(value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      activityLevel === value ? 'bg-orange-500 border-orange-500 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400 dark:hover:border-orange-500/50'
                    }`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Calculate button */}
            <div className="space-y-2">
              <button type="button" onClick={handleCalc} disabled={!canCalc}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-100 dark:bg-orange-400/15 text-orange-700 dark:text-orange-400 text-sm font-medium hover:bg-orange-200 dark:hover:bg-orange-400/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                <Zap size={14} /> {t('settings.calculate')}
              </button>
              {calcResult && (
                <p className="text-xs text-slate-500 dark:text-slate-400 pl-1">
                  {t('settings.recommended')} <span className="font-semibold text-slate-700 dark:text-slate-200">{t('settings.recommendedValue', { calories: calcResult.calories.toLocaleString(), protein: calcResult.protein })}</span>
                  {!latestWeight && <span className="text-slate-400">{t('settings.assumedWeight')}</span>}
                </p>
              )}
            </div>
          </div>

          {/* Goals — auto-filled by calculate, or manual */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">{t('settings.dailyGoals')}</h3>
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.calories')}</span>
                <input type="number" value={calorieGoal} onChange={(e) => setCalorieGoal(e.target.value)} placeholder="2000" min={0} className={INPUT_CLS} />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.protein')}</span>
                <input type="number" value={proteinGoal} onChange={(e) => setProteinGoal(e.target.value)} placeholder="150" min={0} className={INPUT_CLS} />
              </label>
            </div>
            <label className="block mt-4">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('settings.startsFrom')}</span>
              <input type="date" value={goalEffectiveDate} onChange={(e) => setGoalEffectiveDate(e.target.value)} className={`${INPUT_CLS} max-w-[180px]`} />
              <span className="text-xs text-slate-400 dark:text-slate-500 mt-1 block">
                {t('settings.startsFromHint')}
              </span>
            </label>

            {goalTargets.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1">{t('settings.goalHistory')}</span>
                {[...goalTargets].sort((a, b) => b.date.localeCompare(a.date)).map((g) => (
                  <div key={g.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
                    <span className="text-slate-500 dark:text-slate-400">{formatDate(g.date)}</span>
                    <span className="text-slate-700 dark:text-slate-200">
                      {g.calorieGoal ?? '—'} kcal{g.proteinGoal != null ? t('settings.goalProtein', { protein: g.proteinGoal }) : ''}
                    </span>
                    <button type="button" onClick={() => setConfirmGoalTarget(g)} aria-label={t('settings.deleteGoalEntry')}
                      className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 transition-colors">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit"
            className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${saved ? 'bg-green-500 text-white' : 'bg-orange-500 hover:bg-orange-600 text-white'}`}>
            {saved ? t('settings.saved') : t('settings.saveProfile')}
          </button>
        </form>
      </section>

      {/* Stats */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-4">{t('settings.data')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          {[
            { label: t('settings.count.food'), value: foodCount },
            { label: t('settings.count.workouts'), value: workoutCount },
            { label: t('settings.count.supplements'), value: suppCount },
            { label: t('settings.count.body'), value: bodyCount },
            { label: t('settings.count.goals'), value: goalCount },
            { label: t('settings.count.recipes'), value: recipeCount },
            { label: t('settings.count.photos'), value: photoCount ?? '—' },
          ].map(({ label, value }) => (
            <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
              <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleExport} disabled={backupBusy}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            <Download size={14} /> {t('settings.export')}
          </button>
          <button onClick={() => importRef.current?.click()} disabled={backupBusy}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            <Upload size={14} /> {t('settings.import')}
          </button>
          <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">
          {t('settings.backupHint')}
        </p>
        {backupStatus && (
          <p role={backupStatus.kind === 'error' ? 'alert' : 'status'}
            className={`mt-3 text-sm rounded-lg px-3 py-2 ${
              backupStatus.kind === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-400'
                : 'bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-400'
            }`}>
            {backupStatus.text}
          </p>
        )}
      </section>

      {pendingImport && (
        <ConfirmDialog
          title={t('settings.replaceTitle')}
          message={describeBackup(pendingImport)}
          confirmLabel={t('settings.replaceConfirm')}
          onConfirm={handleConfirmImport}
          onCancel={() => setPendingImport(null)}
        />
      )}

      {confirmGoalTarget && (
        <ConfirmDialog
          title={t('settings.deleteGoalTitle')}
          message={t('settings.deleteGoalMessage', { calories: confirmGoalTarget.calorieGoal ?? '—', date: formatDate(confirmGoalTarget.date) })}
          onConfirm={() => { deleteGoalTarget(confirmGoalTarget.id); setConfirmGoalTarget(null); }}
          onCancel={() => setConfirmGoalTarget(null)}
        />
      )}

      {/* Apple Health sync */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">{t('settings.health.title')}</h2>
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${
            syncStatus === 'connected'
              ? 'bg-emerald-100 dark:bg-emerald-400/15 text-emerald-700 dark:text-emerald-400'
              : syncStatus === 'offline'
                ? 'bg-red-100 dark:bg-red-400/15 text-red-700 dark:text-red-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              syncStatus === 'connected' ? 'bg-emerald-500' : syncStatus === 'offline' ? 'bg-red-500' : 'bg-slate-400'
            }`} />
            {syncStatus === 'connected' ? t('settings.health.connected') : syncStatus === 'offline' ? t('settings.health.offline') : t('settings.health.checking')}
          </span>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
          {lastSyncedAt
            ? t('settings.health.lastChecked', { time: new Date(lastSyncedAt).toLocaleTimeString(locale()) })
            : t('settings.health.waiting')}
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500 leading-relaxed">
          {t('settings.health.intro')}{' '}
          <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 break-all">{WORKOUT_SYNC_SERVER_URL}/api/workouts/webhook</code>.{/* i18n-ignore: a URL */}
          {WORKOUT_SYNC_SERVER_URL.startsWith('http://localhost')
            ? t('settings.health.local')
            : t('settings.health.secret')}{' '}
          {t('settings.health.seeDocs')}{' '}
          <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">fitness-tracker/CLAUDE.md</code>{' '}{/* i18n-ignore: a file path */}{t('settings.health.setupSteps')}
        </p>
      </section>
    </div>
  );
}
