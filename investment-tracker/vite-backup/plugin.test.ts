import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBackupMiddleware } from './plugin';

// The same middleware runs in the dev server and in deploy/backup-server, behind
// a reverse proxy that keeps the original Host header.
let dir: string;
let server: Server;
let base: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'invest-backup-mw-'));
  const mw = createBackupMiddleware(dir);
  server = createServer((req, res) =>
    mw(req, res, () => {
      res.statusCode = 404;
      res.end('next');
    }),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const body = JSON.stringify({
  app: 'investment-tracker',
  version: 1,
  exportedAt: '2026-12-16T10:00:00.000Z',
  transactions: [{ id: 't1' }, { id: 't2' }],
  assets: [],
  wallets: [],
});

describe('createBackupMiddleware', () => {
  it('saves, lists and returns a backup', async () => {
    const saved = await fetch(`${base}/__backup?kind=manual`, { method: 'POST', body });
    expect(saved.status).toBe(200);
    const { backup } = (await saved.json()) as { backup: { name: string } };
    const list = (await (await fetch(`${base}/__backup`)).json()) as { backups: { name: string }[] };
    expect(list.backups.map((b) => b.name)).toContain(backup.name);
    const one = await fetch(`${base}/__backup/${encodeURIComponent(backup.name)}`);
    expect(await one.text()).toBe(body);
  });

  it('deletes a backup, and refuses names that are not backups', async () => {
    const saved = await fetch(`${base}/__backup?kind=manual&force=1`, {
      method: 'POST',
      body: body.replace('t2', 't3'),
    });
    const { backup } = (await saved.json()) as { backup: { name: string } };
    const url = `${base}/__backup/${encodeURIComponent(backup.name)}`;
    expect((await fetch(url, { method: 'DELETE' })).status).toBe(200);
    expect((await fetch(url)).status).toBe(404);
    expect((await fetch(url, { method: 'DELETE' })).status).toBe(404);
    expect((await fetch(`${base}/__backup/${encodeURIComponent('../package.json')}`, { method: 'DELETE' })).status).toBe(404);
    expect((await fetch(`${base}/__backup`, { method: 'DELETE' })).status).toBe(405);
  });

  it('passes other paths to the next handler', async () => {
    const res = await fetch(`${base}/index.html`);
    expect(await res.text()).toBe('next');
  });

  // fetch() won't override Host, so these go through http.request.
  const getStatus = (headers: Record<string, string>) =>
    new Promise<number>((resolve, reject) => {
      const req = request(`${base}/__backup`, { headers }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });

  it('accepts a page whose Origin matches the proxied Host, refuses any other origin', async () => {
    const host = 'investments.orbitos.live';
    expect(await getStatus({ host, origin: `https://${host}` })).toBe(200);
    expect(await getStatus({ host, origin: 'https://evil.example.com' })).toBe(403);
  });
});
