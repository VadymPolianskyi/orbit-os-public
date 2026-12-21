import { createServer, request, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBackupMiddleware, isTrustedRequest } from './backupPlugin.ts';
import { listBackups } from './backupStore.ts';

const payload = { version: 2, entries: [{ id: 'a' }], monthConfigs: [{ year: 2026, month: 1, plannedSalary: 1 }] };

describe('isTrustedRequest', () => {
  const ok = (headers: Record<string, string>) => isTrustedRequest({ headers });
  it('accepts same-origin loopback requests', () => {
    expect(ok({ host: 'localhost:5174' })).toBe(true);
    expect(ok({ host: 'localhost:5174', origin: 'http://localhost:5174', 'sec-fetch-site': 'same-origin' })).toBe(true);
    expect(ok({ host: '127.0.0.1:5174', 'sec-fetch-site': 'none' })).toBe(true);
    expect(ok({ host: '[::1]:5174' })).toBe(true);
  });
  it('rejects a non-loopback Host (DNS rebinding)', () => {
    expect(ok({ host: 'evil.example.com' })).toBe(false);
    expect(ok({ host: 'localhost.evil.com' })).toBe(false);
    expect(ok({})).toBe(false);
  });
  it('rejects another origin or a cross-site fetch', () => {
    expect(ok({ host: 'localhost:5174', origin: 'https://evil.example.com' })).toBe(false);
    expect(ok({ host: 'localhost:5174', origin: 'http://localhost:5176' })).toBe(false);
    expect(ok({ host: 'localhost:5174', 'sec-fetch-site': 'cross-site' })).toBe(false);
  });
  it('accepts a deployed hostname only when it is listed as trusted', () => {
    const trusted = ['finance.orbitos.live'];
    const req = { host: 'finance.orbitos.live', origin: 'https://finance.orbitos.live', 'sec-fetch-site': 'same-origin' };
    expect(isTrustedRequest({ headers: req })).toBe(false);
    expect(isTrustedRequest({ headers: req }, trusted)).toBe(true);
    expect(isTrustedRequest({ headers: { host: 'finance.orbitos.live:443' } }, trusted)).toBe(true);
    expect(isTrustedRequest({ headers: { host: 'evil.orbitos.live' } }, trusted)).toBe(false);
    expect(isTrustedRequest({ headers: { host: 'finance.orbitos.live.evil.com' } }, trusted)).toBe(false);
    expect(isTrustedRequest({ headers: { ...req, origin: 'https://saude.orbitos.live' } }, trusted)).toBe(false);
    expect(isTrustedRequest({ headers: { ...req, 'sec-fetch-site': 'same-site' } }, trusted)).toBe(false);
  });
});

describe('backup middleware over HTTP', () => {
  let server: Server;
  let dir: string;
  let port: number;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'financa-plugin-'));
    const mw = createBackupMiddleware(dir);
    server = createServer((req, res) => {
      req.url = (req.url ?? '/').replace(/^\/__backups/, '') || '/';
      void mw(req, res, () => {
        res.statusCode = 404;
        res.end('next');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  function call(method: string, path: string, body?: string, headers: Record<string, string> = {}) {
    return new Promise<{ status: number; text: string }>((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, method, path, headers: { host: `localhost:${port}`, ...headers } },
        (res) => {
          let text = '';
          res.on('data', (c) => (text += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
        },
      );
      req.on('error', reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  it('saves, lists and returns a backup', async () => {
    const saved = await call('POST', '/__backups', JSON.stringify(payload));
    expect(saved.status).toBe(200);
    const { name } = JSON.parse(saved.text);
    expect(name).toMatch(/^finance-\d{8}-\d{6}-e1-m1\.json$/);

    const list = JSON.parse((await call('GET', '/__backups')).text);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name, entries: 1, monthConfigs: 1 });

    const got = await call('GET', `/__backups/${name}`);
    expect(JSON.parse(got.text)).toEqual(payload);
  });

  it('answers 200/unchanged for a repeat and 200/empty for an empty state', async () => {
    expect(JSON.parse((await call('POST', '/__backups', JSON.stringify(payload))).text)).toEqual({ saved: false, reason: 'unchanged' });
    expect(JSON.parse((await call('POST', '/__backups', JSON.stringify({ ...payload, entries: [], monthConfigs: [] }))).text)).toEqual({
      saved: false,
      reason: 'empty',
    });
  });

  it('400s on bad JSON and on a non-export body', async () => {
    expect((await call('POST', '/__backups', '{nope')).status).toBe(400);
    expect((await call('POST', '/__backups', JSON.stringify({ hi: 1 }))).status).toBe(400);
  });

  it('404s on a missing or malformed name; never serves outside the folder', async () => {
    expect((await call('GET', '/__backups/finance-20000101-000000-e1-m1.json')).status).toBe(404);
    expect((await call('GET', '/__backups/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
  });

  it('403s a cross-origin request and writes nothing', async () => {
    const before = listBackups(dir).length;
    const r = await call('POST', '/__backups', JSON.stringify({ ...payload, entries: [{ id: 'x' }, { id: 'y' }] }), {
      origin: 'https://evil.example.com',
    });
    expect(r.status).toBe(403);
    expect(listBackups(dir)).toHaveLength(before);
    expect((await call('GET', '/__backups', undefined, { host: 'evil.example.com' })).status).toBe(403);
  });
});
