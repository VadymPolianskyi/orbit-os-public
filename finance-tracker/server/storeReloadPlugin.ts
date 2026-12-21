import type { Plugin } from 'vite';

/**
 * Editing a Zustand store module must reload the page, never hot-swap it.
 * Hot-swapping creates a second instance of the store: the UI moves to the new
 * one while code that captured the old one keeps reading it — the auto-backup
 * did, and kept sending the same old snapshot ("unchanged") while the badge said
 * all was well. Migrations live alongside and also only make sense on a fresh load.
 */
export function storeReloadPlugin(): Plugin {
  return {
    name: 'financa-store-full-reload',
    apply: 'serve',
    hotUpdate({ file }) {
      if (this.environment.name !== 'client') return;
      const f = file.replace(/\\/g, '/');
      if (!/\/src\/(store|migrations)\/[^/]+\.ts$/.test(f) || f.includes('.test.')) return;
      this.environment.hot.send({ type: 'full-reload' });
      return [];
    },
  };
}
