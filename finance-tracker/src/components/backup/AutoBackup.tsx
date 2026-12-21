import { useEffect } from 'react';
import { startAutoBackup } from '../../store/autoBackup';

/** Mounts the disk-backup watcher for the life of the app. Renders nothing. */
export function AutoBackup() {
  useEffect(() => startAutoBackup(), []);
  return null;
}
