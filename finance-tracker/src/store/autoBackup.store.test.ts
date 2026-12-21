// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFinancialStore } from './financialStore';
import { backupNow, startAutoBackup, DEBOUNCE_MS, HEARTBEAT_MS, STARTUP_DELAY_MS } from './autoBackup';
import { getBackupStatus, resetBackupStatus } from '../utils/backupStatus';
import type { MonthlyEntry } from '../types';

const entry = (id: string): MonthlyEntry =>
  ({ id, year: 2026, month: 10, categoryId: 'c', name: id, plannedAmount: 100, isPaid: false }) as MonthlyEntry;

const jsonRes = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  resetBackupStatus();
  fetchMock = vi.fn().mockImplementation(async () => jsonRes({ saved: true, name: 'n.json' }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

describe('backupNow', () => {
  it('never sends an empty state — it would only be a worse "latest backup"', async () => {
    expect(await backupNow({ force: true })).toEqual({ ok: true, saved: false, reason: 'empty' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the whole export payload and records success', async () => {
    useFinancialStore.setState({ entries: [entry('a'), entry('b')] });
    const out = await backupNow({ force: true });
    expect(out).toMatchObject({ ok: true, saved: true });
    expect(bodyOf(0)).toMatchObject({ version: 2, entries: [{ id: 'a' }, { id: 'b' }] });
    expect(getBackupStatus().health).toBe('ok');
  });

  it('does not resend identical data unless forced', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    await backupNow({ force: true });
    expect(await backupNow()).toMatchObject({ saved: false, reason: 'unchanged' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await backupNow({ force: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    useFinancialStore.setState({ entries: [entry('a'), entry('b')] });
    await backupNow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('a failed send is not remembered as sent, and flags the status', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await backupNow()).toMatchObject({ ok: false, kind: 'unavailable' });
    expect(getBackupStatus().health).toBe('unavailable');
    expect(await backupNow()).toMatchObject({ ok: true, saved: true }); // retried, because the first never landed
  });
});

describe('startAutoBackup', () => {
  it('saves shortly after startup', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    const stop = startAutoBackup();
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('a burst of edits becomes one backup after the quiet period', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    const stop = startAutoBackup();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    fetchMock.mockClear();

    for (const id of ['b', 'c', 'd']) {
      useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, entry(id)] });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1000);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(0).entries).toHaveLength(4);
    stop();
  });

  it('re-confirms on a heartbeat even when nothing changed', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    const stop = startAutoBackup();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('flushes right away when the page is hidden', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    const stop = startAutoBackup();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    fetchMock.mockClear();
    useFinancialStore.setState({ entries: [entry('a'), entry('b')] });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    stop();
  });

  it('stop() ends everything', async () => {
    useFinancialStore.setState({ entries: [entry('a')] });
    const stop = startAutoBackup();
    stop();
    useFinancialStore.setState({ entries: [entry('a'), entry('b')] });
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
