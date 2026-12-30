// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BackupSettings } from './BackupSettings';
import type { BackupStatus } from '../../utils/backup';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: BackupStatus = {
  configured: true,
  redirectUri: 'https://orbitos.live/__drive/callback',
  connected: true,
  account: { email: 'owner@example.com', name: 'Owner' },
  folder: { id: 'folder-1', name: 'Orbit backups', link: 'https://drive.google.com/x' },
  settings: { mode: 'daily', everyHours: 12, at: '04:15', weekday: 0, timeZone: 'America/Sao_Paulo', keepDays: 30, keepAtLeast: 5, keepMonthly: 12, exclude: [] },
  hasKey: true,
  keySaved: true,
  job: null,
  nextAt: Date.parse('2026-12-31T07:15:00Z'),
  retrying: false,
  history: [],
  parts: [{ id: 'sync', bytes: 5e6, optional: false }, { id: 'events', bytes: 6e7, optional: true }],
};

let root: Root;
let box: HTMLDivElement;
let status: BackupStatus;
let calls: { path: string; method: string; body: unknown }[];
let refuse: Record<string, string>;

async function show() {
  box = document.createElement('div');
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => root.render(<BackupSettings />));
  await act(async () => {});
}
const button = (text: string) => [...box.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;
const click = async (text: string) => {
  await act(async () => button(text).click());
  await act(async () => {});
};
const choose = (id: string, value: string) =>
  act(async () => {
    const el = box.querySelector<HTMLSelectElement>(id)!;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });

beforeEach(() => {
  status = structuredClone(base);
  calls = [];
  refuse = {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace('/__drive', '');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (path !== '/status') calls.push({ path, method: init.method!, body });
    if (refuse[path]) return { ok: false, json: async () => ({ error: refuse[path] }) };
    if (path === '/settings') status = { ...status, settings: body };
    if (path === '/key/saved') status = { ...status, keySaved: true };
    if (path === '/run') status = { ...status, job: { kind: 'backup', phase: 'uploading', startedAt: 0, done: 25e6, total: 1e8, speed: 5e6, eta: 15 } };
    const special: Record<string, unknown> = { '/key': { password: 'PASS-1', salt: 'SALT-1' }, '/space': { space: { limit: 16e9, usage: 6e9 } }, '/folders': { folders: [base.folder, { id: 'folder-2', name: 'Second', link: null }] }, '/backups': { backups: [{ name: 'orbit-2026-12-30T071500Z.tar.gz', bytes: 9e7, at: 0, verified: null }] } };
    return { ok: true, json: async () => special[path] ?? status };
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('BackupSettings', () => {
  it('shows nothing to the person who does not own the backup', async () => {
    refuse['/status'] = 'NOT_OWNER';
    await show();
    expect(box.innerHTML).toBe('');
  });

  it('not connected: only the way to connect', async () => {
    Object.assign(status, { connected: false, folder: null, account: null, hasKey: false });
    await show();
    expect(button('Connect Google Drive')).toBeTruthy();
    expect(box.textContent).not.toContain('Schedule');
  });

  it('starts a backup and shows how far it is', async () => {
    await show();
    await click('Back up now');
    const bar = box.querySelector('[role=progressbar]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(box.textContent).toContain('25.0 MB of 100 MB · 5.0 MB/s · 15 seconds left');
    expect(button('Stop')).toBeTruthy();
    expect(button('Disconnect').disabled).toBe(true);
  });

  it('saves the schedule, the retention and what is included', async () => {
    await show();
    expect(button('Saved').disabled).toBe(true);
    await choose('#plan-mode', 'weekly');
    await choose('#plan-day', '5');
    await choose('#plan-keep', '90');
    const [always, optional] = box.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect(always.disabled).toBe(true);
    await act(async () => optional.click());
    await click('Save');
    const put = calls.find((c) => c.path === '/settings')!;
    expect(put.method).toBe('PUT');
    expect(put.body).toMatchObject({ mode: 'weekly', weekday: 5, keepDays: 90, exclude: ['events'], timeZone: 'America/Sao_Paulo' });
    expect(button('Saved').disabled).toBe(true);
  });

  it('lists the main data first, and does not make an empty inbox look like missing workouts', async () => {
    status.parts = [{ id: 'ai', bytes: 144, optional: false }, { id: 'fitness', bytes: 0, optional: false }, { id: 'new-app', bytes: 5, optional: false }, { id: 'sync', bytes: 5e6, optional: false }];
    await show();
    const rows = [...box.querySelectorAll('fieldset li')].map((li) => li.textContent!);
    expect(rows[0]).toContain('workouts');
    expect(rows[0]).toContain('5.0 MB · always');
    expect(rows[1]).toMatch(/Apple Health inbox.*empty · always/);
    expect(rows.at(-1)).toContain('new-app');
    expect(box.querySelector('fieldset')!.textContent).toContain('may still be only in the browser');
  });

  it('shows the recovery key only on request, and warns until it is saved', async () => {
    status.keySaved = false;
    await show();
    expect(box.textContent).toContain('Save your recovery key now');
    expect(box.textContent).not.toContain('PASS-1');
    await click('Show the key');
    expect(box.textContent).toContain('PASS-1');
    await click('I saved it');
    expect(box.textContent).not.toContain('PASS-1');
    expect(box.textContent).not.toContain('Save your recovery key now');
  });

  it('changes the folder, and says why when it cannot', async () => {
    await show();
    await click('Change folder');
    refuse['/folder'] = 'CANNOT_WRITE';
    await click('Use this one');
    expect(calls.at(-1)).toMatchObject({ path: '/folder', body: { id: 'folder-2' } });
    expect(box.querySelector('[role=status]')!.textContent).toContain('can’t write to that folder');
  });

  it('a failed backup says what to do; an expired connection offers to connect again', async () => {
    status.history = [{ kind: 'backup', trigger: 'schedule', startedAt: 0, endedAt: 1, status: 'failed', error: 'RECONNECT' }];
    await show();
    expect(box.textContent).toContain('Google ended the connection');
    expect(button('Connect again')).toBeTruthy();
  });

  it('what Google came back with is shown once, then leaves the address', async () => {
    window.history.replaceState(null, '', '/settings?drive=DENIED');
    await show();
    expect(box.querySelector('[role=status]')!.textContent).toContain('wasn’t given permission');
    expect(window.location.search).toBe('');
  });

  it('lists the copies and tests one', async () => {
    await show();
    await click('Show the copies');
    await click('Test restore');
    expect(calls.at(-1)).toMatchObject({ path: '/verify', body: { name: 'orbit-2026-12-30T071500Z.tar.gz' } });
  });
});
