import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { BACKUP_KINDS, deleteBackup, listBackups, readBackup, writeBackup, type BackupKind } from './backupFiles';

const ROUTE = '/__backup';
const MAX_BODY = 128 * 1024 * 1024;

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Backup is too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Only the app itself (same origin) may touch the backups, not any page the browser has open. */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin GETs and non-browser tools send none
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * Connect-style handler for the backup endpoints, shared by the dev server (below)
 * and the deployed backup server (deploy/backup-server):
 *
 *   GET  /__backup            → { dir, backups: BackupInfo[] }
 *   GET  /__backup/<name>     → the backup file
 *   POST /__backup?kind=…     → writes the request body as a new backup
 *   DELETE /__backup/<name>   → removes that backup
 *
 * `req.url` is the full path (it is mounted without a prefix).
 */
export function createBackupMiddleware(dir: string) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== ROUTE && !url.pathname.startsWith(`${ROUTE}/`)) return next();
    if (!sameOrigin(req)) return send(res, 403, { error: 'Cross-origin request refused.' });

    try {
      if (req.method === 'GET' && url.pathname === ROUTE) {
        return send(res, 200, { dir, backups: await listBackups(dir) });
      }
      if (req.method === 'DELETE' && url.pathname !== ROUTE) {
        const removed = await deleteBackup(dir, decodeURIComponent(url.pathname.slice(ROUTE.length + 1)));
        return removed ? send(res, 200, { removed: true }) : send(res, 404, { error: 'No such backup.' });
      }
      if (req.method === 'GET') {
        const text = await readBackup(dir, decodeURIComponent(url.pathname.slice(ROUTE.length + 1)));
        return text === null ? send(res, 404, { error: 'No such backup.' }) : send(res, 200, text);
      }
      if (req.method === 'POST' && url.pathname === ROUTE) {
        const kind = (url.searchParams.get('kind') ?? 'auto') as BackupKind;
        if (!BACKUP_KINDS.includes(kind)) return send(res, 400, { error: 'Unknown backup kind.' });
        const result = await writeBackup(dir, await readBody(req), { kind, force: url.searchParams.get('force') === '1' });
        return send(res, result.status === 'shrunk' ? 409 : 200, result);
      }
      return send(res, 405, { error: 'Method not allowed.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Backup failed.';
      // The payload errors are the caller's; anything else is the disk's.
      const bad = /^Backup (body|is too)/.test(message);
      console.warn(`[Backup] ${req.method} ${url.pathname} failed: ${message}`);
      return send(res, bad ? 400 : 500, { error: message });
    }
  };
}

/**
 * Dev-server endpoints that keep timestamped copies of the app's data on disk,
 * outside the browser. `BACKUP_DIR` overrides the default `<project>/backups`.
 */
export function backupPlugin(): Plugin {
  return {
    name: 'investment-tracker-backup',
    configureServer(server) {
      const dir = process.env.BACKUP_DIR
        ? path.resolve(process.env.BACKUP_DIR)
        : path.resolve(server.config.root, 'backups');
      server.middlewares.use(createBackupMiddleware(dir));
    },
  };
}
