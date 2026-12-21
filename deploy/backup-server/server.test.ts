import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHandler } from './server.ts';

let root: string;
let server: Server;
let port: number;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'orbit-backup-server-'));
  server = createServer(
    createHandler({
      financeDir: join(root, 'finance'),
      investmentDir: join(root, 'investment'),
      financeHost: 'finance.orbitos.live',
    }),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

// Requests arrive through Caddy, which keeps the public Host header.
function call(method: string, path: string, headers: Record<string, string>, body?: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

const finance = { host: 'finance.orbitos.live', origin: 'https://finance.orbitos.live', 'sec-fetch-site': 'same-origin' };
const investments = { host: 'investments.orbitos.live', origin: 'https://investments.orbitos.live' };

describe('backup server', () => {
  it('answers its health check', async () => {
    expect((await call('GET', '/health', {})).status).toBe(200);
  });

  it('stores a finance backup and lists it', async () => {
    const payload = JSON.stringify({ version: 2, exportedAt: 'x', entries: [{ id: 'e1' }], monthConfigs: [{ year: 2026, month: 12 }] });
    const saved = await call('POST', '/__backups', finance, payload);
    expect(saved.status).toBe(200);
    expect(JSON.parse(saved.body)).toMatchObject({ saved: true });
    const list = await call('GET', '/__backups', finance);
    expect(JSON.parse(list.body)).toHaveLength(1);
    expect(readdirSync(join(root, 'finance'))).toHaveLength(1);
  });

  it('refuses finance backups under any other hostname', async () => {
    expect((await call('GET', '/__backups', { host: 'evil.orbitos.live' })).status).toBe(403);
    expect((await call('GET', '/__backups', { ...finance, origin: 'https://saude.orbitos.live' })).status).toBe(403);
  });

  it('stores an investment backup and lists it', async () => {
    const payload = JSON.stringify({ app: 'investment-tracker', version: 1, exportedAt: '2026-12-16T10:00:00.000Z', transactions: [{ id: 't1' }], assets: [], wallets: [] });
    const saved = await call('POST', '/__backup?kind=manual', investments, payload);
    expect(saved.status).toBe(200);
    const list = JSON.parse((await call('GET', '/__backup', investments)).body);
    expect(list.backups).toHaveLength(1);
    expect((await call('GET', '/__backup', { ...investments, origin: 'https://evil.example.com' })).status).toBe(403);
  });

  it('404s anything else', async () => {
    expect((await call('GET', '/', finance)).status).toBe(404);
    expect((await call('GET', '/__backupsX', finance)).status).toBe(404);
  });
});
