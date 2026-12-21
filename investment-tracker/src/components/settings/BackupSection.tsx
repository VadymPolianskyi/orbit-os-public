import { useState } from 'react';
import { Download, Upload, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { exportToJSON, readImportFile, validateImport, describeImport, type ImportData } from '../../utils/exportImport';
import { snapshotStores, applyImport } from '../../store/backup';
import { fetchServerBackup, saveBackup } from '../../utils/backupClient';
import { BackupHistory } from './BackupHistory';
import { useAutoBackupStatus } from '../../store/autoBackupStatusStore';
import { t } from '../../i18n';

type Status = { kind: 'success' | 'error'; text: string } | null;

const buttonClass =
  'flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors';

export function BackupSection() {
  const [pending, setPending] = useState<{ fileName: string; data: ImportData } | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [historyKey, setHistoryKey] = useState(0);

  function handleExport() {
    try {
      exportToJSON(snapshotStores());
      setStatus({ kind: 'success', text: t('backup.downloaded') });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : t('backup.exportFailed') });
    }
  }

  // Validate first, then ask for confirmation, and only then overwrite.
  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setPending(null);
    setStatus(null);
    let json: unknown;
    try {
      json = await readImportFile(file);
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : t('backup.readFileFailed') });
      return;
    }
    stageImport(file.name, json);
  }

  // A restore from the on-disk history goes through the same validate-then-confirm path as a file.
  async function handleRestore(name: string) {
    setPending(null);
    setStatus(null);
    let json: unknown;
    try {
      json = await fetchServerBackup(name);
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : t('backup.readBackupFailed') });
      return;
    }
    stageImport(name, json);
  }

  function stageImport(fileName: string, json: unknown) {
    const result = validateImport(json);
    if (!result.ok) {
      setStatus({ kind: 'error', text: result.error });
      return;
    }
    setPending({ fileName, data: result.data });
  }

  async function confirmImport() {
    if (!pending) return;
    const data = pending.data;
    // Overwriting is irreversible, so keep a copy of what is about to be replaced.
    let safety = t('backup.copySaved');
    try {
      await saveBackup('pre-restore');
    } catch {
      safety = t('backup.copyFailed');
    }
    applyImport(data);
    useAutoBackupStatus.getState().set({ shrunk: null }); // restored data is the new baseline
    const { replaced } = describeImport(data);
    setPending(null);
    setHistoryKey((k) => k + 1);
    setStatus({ kind: 'success', text: t('backup.imported', { list: replaced.join(', '), safety }) });
  }

  const summary = pending ? describeImport(pending.data) : null;

  return (
    <div className="mt-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('backup.title')}</h2>
      </div>
      <div className="px-4 py-4 space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('backup.intro')}
        </p>
        <BackupHistory onRestore={handleRestore} refreshKey={historyKey} />
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleExport} className={buttonClass}>
            <Download size={14} /> {t('backup.export')}
          </button>
          <label className={`${buttonClass} cursor-pointer`}>
            <Upload size={14} /> {t('backup.import')}
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFile}
              className="hidden"
              aria-label={t('backup.importFile')}
            />
          </label>
        </div>

        {pending && summary && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm">
            <div className="flex items-start gap-2 text-amber-800 dark:text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">
                  {t('backup.willOverwrite', { file: pending.fileName, list: summary.replaced.join(', ') })}
                </p>
                {summary.kept.length > 0 && (
                  <p className="text-amber-700 dark:text-amber-300">
                    {t('backup.keptList', { list: summary.kept.join(', ') })}
                  </p>
                )}
                <p className="text-amber-700 dark:text-amber-300">{t('backup.autoCopy')}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-3">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={confirmImport}
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-red-600 dark:bg-red-500 text-white hover:bg-red-700 hover:dark:bg-red-600"
              >
                {t('backup.overwrite')}
              </button>
            </div>
          </div>
        )}

        {status && (
          <p
            role={status.kind === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-1.5 text-sm ${
              status.kind === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {status.kind === 'success' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
            {status.text}
          </p>
        )}
      </div>
    </div>
  );
}
