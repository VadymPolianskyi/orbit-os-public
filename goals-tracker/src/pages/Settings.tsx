import { useRef, useState } from 'react';
import { Download, Upload, CheckCircle2, AlertCircle } from 'lucide-react';
import { useGoalStore } from '../store/goalStore';
import { useHabitStore } from '../store/habitStore';
import { useHobbyStore } from '../store/hobbyStore';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { describeImport, fileAttachmentsOf, readImportFile, validateImport, type BackupSections } from '../utils/exportImport';
import { exportBackup, restoreBackup } from '../utils/backupActions';
import { t } from '../i18n';

function StatRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-slate-50 dark:border-slate-800/60 last:border-0">
      <span className="text-sm text-slate-600 dark:text-slate-300">{label}</span>
      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{value}</span>
    </div>
  );
}

type Notice = { kind: 'success' | 'error'; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const success = notice.kind === 'success';
  const Icon = success ? CheckCircle2 : AlertCircle;
  return (
    <p
      role={success ? 'status' : 'alert'}
      className={`flex items-start gap-1.5 text-sm mt-3 ${
        success ? 'text-green-600 dark:text-green-400' : 'text-rose-600 dark:text-rose-400'
      }`}
    >
      <Icon size={14} className="flex-shrink-0 mt-0.5" /> {notice.text}
    </p>
  );
}

const BUTTON = 'flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50';

export function Settings() {
  const { paths, goals, subGoals, tasks, timeEntries } = useGoalStore();
  const { habits, logs } = useHabitStore();
  const hobbies = useHobbyStore((s) => s.hobbies);
  const trackedDays = Object.keys(logs).length;
  const attachedFiles = fileAttachmentsOf(goals).length;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportNotice, setExportNotice] = useState<Notice>(null);
  const [importNotice, setImportNotice] = useState<Notice>(null);
  const [pendingImport, setPendingImport] = useState<BackupSections | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleExport() {
    setBusy(true);
    setExportNotice(null);
    try {
      const { missingFiles } = await exportBackup();
      setExportNotice({
        kind: 'success',
        text:
          missingFiles > 0
            ? `${t('settings.downloaded')} ${t('settings.missingFiles', { count: missingFiles })}`
            : t('settings.downloaded'),
      });
    } catch (e) {
      setExportNotice({ kind: 'error', text: t('settings.exportFailed', { error: e instanceof Error ? e.message : String(e) }) });
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    setImportNotice(null);
    try {
      const result = validateImport(await readImportFile(file));
      if (result.ok) setPendingImport(result.data);
      else setImportNotice({ kind: 'error', text: result.error });
    } catch (err) {
      setImportNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  }

  async function confirmImport() {
    if (!pendingImport) return;
    const data = pendingImport;
    setPendingImport(null);
    setBusy(true);
    try {
      await restoreBackup(data);
      setImportNotice({ kind: 'success', text: t('settings.imported') });
    } catch (e) {
      setImportNotice({
        kind: 'error',
        text: t('settings.importFailed', { error: e instanceof Error ? e.message : String(e) }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('settings.title')}</h1>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">{t('settings.yourData')}</h2>
        <StatRow label={t('settings.paths')} value={paths.length} />
        <StatRow label={t('settings.goals')} value={goals.length} />
        <StatRow label={t('settings.subGoals')} value={subGoals.length} />
        <StatRow label={t('settings.tasks')} value={tasks.length} />
        <StatRow label={t('settings.timeEntries')} value={timeEntries.length} />
        <StatRow label={t('settings.habits')} value={habits.length} />
        <StatRow label={t('settings.trackedDays')} value={trackedDays} />
        <StatRow label={t('settings.hobbies')} value={hobbies.length} />
        <StatRow label={t('settings.attachedFiles')} value={attachedFiles} />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-1">{t('settings.export')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-450 mb-3">
          {t('settings.exportText')}
        </p>
        <button
          onClick={handleExport}
          disabled={busy}
          className={`${BUTTON} bg-violet-500 hover:bg-violet-600 text-white`}
        >
          <Download size={14} /> {t('settings.exportJson')}
        </button>
        <NoticeLine notice={exportNotice} />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-1">{t('settings.import')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-450 mb-3">
          {t('settings.importText')}
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFile}
          className="hidden"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          className={`${BUTTON} border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:dark:bg-slate-800/50`}
        >
          <Upload size={14} /> {t('settings.importJson')}
        </button>
        <NoticeLine notice={importNotice} />
      </div>

      {pendingImport && (
        <ConfirmDialog
          message={describeImport(pendingImport)}
          confirmLabel={t('settings.overwrite')}
          onCancel={() => setPendingImport(null)}
          onConfirm={confirmImport}
        />
      )}
    </div>
  );
}
