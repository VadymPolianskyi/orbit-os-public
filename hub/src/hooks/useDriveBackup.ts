import { useCallback, useEffect, useState } from 'react';
import { backupCall, BackupError, needsAttention, type BackupStatus } from '../utils/backup';

const IDLE_MS = 30_000;
const BUSY_MS = 1_000;
const ALERT_MS = 15 * 60_000;

/** The backup's live status: every second while a job runs, every half minute otherwise. */
export function useDriveBackup() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      backupCall<BackupStatus>('/status').then(
        (s) => {
          setStatus(s);
          setError(null);
        },
        (e: BackupError) => setError(e.code)
      ),
    []
  );
  const busy = Boolean(status?.job);
  useEffect(() => {
    void load();
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), busy ? BUSY_MS : IDLE_MS);
    return () => clearInterval(timer);
  }, [busy, load]);

  return { status, error, setStatus, reload: load };
}

/** Only "does the backup need you?", for the header. Not the owner, or no service: false. */
export function useBackupAlert(view: string): boolean {
  const [alert, setAlert] = useState(false);
  useEffect(() => {
    const ask = () =>
      backupCall<BackupStatus>('/status').then(
        (s) => setAlert(needsAttention(s)),
        () => setAlert(false)
      );
    void ask();
    const timer = setInterval(() => void ask(), ALERT_MS);
    return () => clearInterval(timer);
  }, [view]); // again on every page change: leaving the settings page clears a fixed problem
  return alert;
}
