// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALERT_EVENT,
  ALERT_KEY,
  SHRINK_MIN_ITEMS,
  countItems,
  dismissAlert,
  guardedStorage,
  isShrink,
  readAlerts,
  rescueKeyFor,
} from './guardedStorage';

const blob = (entries: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ state: { entries: Array.from({ length: entries }, (_, i) => ({ id: i })), monthConfigs: [], flag: true, ...extra }, version: 1 });

beforeEach(() => localStorage.clear());

describe('countItems', () => {
  it('sums the top-level arrays of the persisted state', () => {
    expect(countItems(blob(5, { monthConfigs: [1, 2, 3] }))).toBe(8);
  });
  it('is 0 for missing, malformed or state-less payloads', () => {
    expect(countItems(null)).toBe(0);
    expect(countItems('{nope')).toBe(0);
    expect(countItems('{"version":1}')).toBe(0);
    expect(countItems('"x"')).toBe(0);
  });
});

describe('isShrink', () => {
  it('needs a store big enough to matter and a drop to half or less', () => {
    expect(isShrink(514, 46)).toBe(true);
    expect(isShrink(100, 50)).toBe(true);
    expect(isShrink(100, 51)).toBe(false);
    expect(isShrink(SHRINK_MIN_ITEMS - 1, 0)).toBe(false);
    expect(isShrink(SHRINK_MIN_ITEMS, 0)).toBe(true);
  });
});

describe('guardedStorage', () => {
  it('stores and returns values exactly like localStorage', () => {
    guardedStorage.setItem('k', 'v');
    expect(guardedStorage.getItem('k')).toBe('v');
    expect(localStorage.getItem('k')).toBe('v');
    guardedStorage.removeItem?.('k');
    expect(guardedStorage.getItem('k')).toBeNull();
  });

  it('a normal save (growth, small edits) raises nothing', () => {
    guardedStorage.setItem('finance-entries', blob(100));
    guardedStorage.setItem('finance-entries', blob(101));
    guardedStorage.setItem('finance-entries', blob(90));
    expect(localStorage.getItem(rescueKeyFor('finance-entries'))).toBeNull();
    expect(readAlerts()).toEqual({});
  });

  it('the 2026-10-13 case: 514 rows overwritten by 46 keeps the 514 and raises an alert', () => {
    const full = blob(514);
    guardedStorage.setItem('finance-entries', full);
    const onAlert = vi.fn();
    window.addEventListener(ALERT_EVENT, onAlert);

    guardedStorage.setItem('finance-entries', blob(46));

    expect(localStorage.getItem('finance-entries')).toBe(blob(46)); // the write itself is not blocked
    expect(localStorage.getItem(rescueKeyFor('finance-entries'))).toBe(full); // …but the old value survives
    expect(readAlerts()['finance-entries']).toMatchObject({ from: 514, to: 46 });
    expect(onAlert).toHaveBeenCalled();
    window.removeEventListener(ALERT_EVENT, onAlert);
  });

  it('a wipe followed by ordinary use cannot overwrite the good rescue copy', () => {
    const full = blob(514);
    guardedStorage.setItem('finance-entries', full);
    guardedStorage.setItem('finance-entries', blob(46)); // wipe → rescue = full
    guardedStorage.setItem('finance-entries', blob(60));
    guardedStorage.setItem('finance-entries', blob(20)); // another shrink: 60 → 20
    expect(localStorage.getItem(rescueKeyFor('finance-entries'))).toBe(full);
    expect(readAlerts()['finance-entries']).toMatchObject({ from: 514, to: 20 }); // peak is remembered
  });

  it('writing an empty state over a big one is a shrink too', () => {
    guardedStorage.setItem('finance-entries', blob(300));
    guardedStorage.setItem('finance-entries', JSON.stringify({ state: { entries: [], monthConfigs: [] }, version: 1 }));
    expect(readAlerts()['finance-entries']).toMatchObject({ from: 300, to: 0 });
  });

  it('dismissAlert clears one store’s alert (and the key when none are left) but keeps the rescue copy', () => {
    guardedStorage.setItem('finance-entries', blob(100));
    guardedStorage.setItem('finance-entries', blob(5));
    dismissAlert('finance-entries');
    expect(readAlerts()).toEqual({});
    expect(localStorage.getItem(ALERT_KEY)).toBeNull();
    expect(localStorage.getItem(rescueKeyFor('finance-entries'))).not.toBeNull();
  });

  it('never fails a save because of its own bookkeeping', () => {
    guardedStorage.setItem('finance-entries', blob(100));
    // A quota failure while preserving the old value must not stop the real write.
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.endsWith('.rescue')) throw new Error('quota');
      return real.call(this, k, v);
    };
    try {
      expect(() => guardedStorage.setItem('finance-entries', blob(3))).not.toThrow();
      expect(localStorage.getItem('finance-entries')).toBe(blob(3));
    } finally {
      Storage.prototype.setItem = real;
    }
  });
});
