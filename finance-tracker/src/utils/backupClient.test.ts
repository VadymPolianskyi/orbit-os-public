import { describe, expect, it, vi } from 'vitest';
import { fetchServerBackup, listServerBackups, postBackup } from './backupClient';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const html = () => new Response('<!doctype html><div id="root"></div>', { status: 200, headers: { 'content-type': 'text/html' } });

describe('postBackup', () => {
  it('reports saved / unchanged / empty from the server', async () => {
    expect(await postBackup({}, vi.fn().mockResolvedValue(json({ saved: true, name: 'n.json' })))).toEqual({
      ok: true, saved: true, reason: undefined, name: 'n.json',
    });
    expect(await postBackup({}, vi.fn().mockResolvedValue(json({ saved: false, reason: 'unchanged' })))).toMatchObject({
      ok: true, saved: false, reason: 'unchanged',
    });
  });

  it('treats an HTML answer as "no backup endpoint" — Vite serves index.html for unknown URLs', async () => {
    expect(await postBackup({}, vi.fn().mockResolvedValue(html()))).toMatchObject({ ok: false, kind: 'unavailable' });
  });

  it('treats a network failure as unavailable', async () => {
    expect(await postBackup({}, vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))).toMatchObject({ ok: false, kind: 'unavailable' });
  });

  it('a JSON error status is an error, not unavailable', async () => {
    expect(await postBackup({}, vi.fn().mockResolvedValue(json({ error: 'forbidden' }, 403)))).toMatchObject({ ok: false, kind: 'error' });
  });

  it('only asks for keepalive when the payload fits the browser’s limit', async () => {
    const f = vi.fn().mockResolvedValue(json({ saved: true }));
    await postBackup({ small: 1 }, f, true);
    expect(f.mock.calls[0][1].keepalive).toBe(true);
    await postBackup({ big: 'x'.repeat(70_000) }, f, true);
    expect(f.mock.calls[1][1].keepalive).toBe(false);
    await postBackup({ small: 1 }, f, false);
    expect(f.mock.calls[2][1].keepalive).toBe(false);
  });
});

describe('listServerBackups / fetchServerBackup', () => {
  it('returns the list, or null when the endpoint is missing', async () => {
    const rows = [{ name: 'a', at: 'x', entries: 1, monthConfigs: 1, bytes: 1 }];
    expect(await listServerBackups(vi.fn().mockResolvedValue(json(rows)))).toEqual(rows);
    expect(await listServerBackups(vi.fn().mockResolvedValue(html()))).toBeNull();
    expect(await listServerBackups(vi.fn().mockRejectedValue(new Error('x')))).toBeNull();
  });

  it('fetches one backup by its encoded name, null on any failure', async () => {
    const f = vi.fn().mockResolvedValue(json({ entries: [], monthConfigs: [] }));
    expect(await fetchServerBackup('finance-1.json', f)).toEqual({ entries: [], monthConfigs: [] });
    expect(f.mock.calls[0][0]).toBe('/__backups/finance-1.json');
    expect(await fetchServerBackup('x', vi.fn().mockResolvedValue(json({}, 404)))).toBeNull();
    expect(await fetchServerBackup('x', vi.fn().mockResolvedValue(html()))).toBeNull();
  });
});
