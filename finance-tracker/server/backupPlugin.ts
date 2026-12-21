import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { MAX_BODY_BYTES, defaultBackupDir, isBackupName, listBackups, readBackup, saveBackup } from './backupStore.ts';

// Dev/preview-server endpoints for the disk backups — see backupStore.ts for why
// they exist. The app talks to them through src/utils/backupClient.ts.
//
//   GET  /__backups        → [{ name, at, entries, monthConfigs, bytes }], newest first
//   GET  /__backups/<name> → that backup's export payload
//   POST /__backups        → save one (body: an export payload)
//
// This serves the user's finances, so it only answers requests that provably
// come from this app on this machine; see `isTrustedRequest`.

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * - Host must be a loopback name: a DNS-rebinding page reaches us under its own
 *   hostname, never "localhost".
 * - If the browser sent an Origin, it must be this very host (a form POST from
 *   another site carries its own origin).
 * - Fetch-metadata, when present, must say same-origin (or a direct navigation).
 * No CORS headers are ever set, so another origin can't read a response either.
 *
 * `trustedHosts` adds exact hostnames (no port) for a deployment behind a reverse
 * proxy, e.g. ['finance.orbitos.live'] (deploy/backup-server). The proxy's login
 * gate protects it there; the Origin and fetch-metadata rules still apply.
 */
export function isTrustedRequest(req: Pick<IncomingMessage, 'headers'>, trustedHosts: readonly string[] = []): boolean {
  const host = req.headers.host;
  if (!host) return false;
  const hostname = host.replace(/:\d+$/, '').toLowerCase();
  if (!LOCAL_HOST.test(host) && !trustedHosts.includes(hostname)) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return false;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
  return true;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(text);
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

/** Connect-style handler; expects `req.url` relative to the mount point. */
export function createBackupMiddleware(dir: string, trustedHosts: readonly string[] = []) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    try {
      if (!isTrustedRequest(req, trustedHosts)) return send(res, 403, { error: 'forbidden' });

      const path = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '');

      if (req.method === 'GET' && path === '') return send(res, 200, listBackups(dir));

      if (req.method === 'GET') {
        const body = isBackupName(path) ? readBackup(dir, path) : null;
        return body === null ? send(res, 404, { error: 'not found' }) : send(res, 200, body);
      }

      if (req.method === 'POST' && path === '') {
        const raw = await readBody(req);
        if (raw === null) return send(res, 413, { error: 'too large' });
        let payload: unknown;
        try {
          payload = JSON.parse(raw);
        } catch {
          return send(res, 400, { error: 'invalid json' });
        }
        const result = saveBackup(dir, payload);
        return send(res, result.saved || result.reason !== 'invalid' ? 200 : 400, result);
      }

      next();
    } catch (err) {
      send(res, 500, { error: err instanceof Error ? err.message : 'error' });
    }
  };
}

export function backupPlugin(dir: string = defaultBackupDir()): Plugin {
  const middleware = createBackupMiddleware(dir);
  return {
    name: 'financa-disk-backups',
    configureServer(server) {
      server.middlewares.use('/__backups', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/__backups', middleware);
    },
  };
}
