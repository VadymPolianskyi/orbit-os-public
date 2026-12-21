import { describe, it, expect } from 'vitest';
import { lastValidDay, packageStatus, bestPackage, formatExpiry } from './expiry';
import { med, pkg, info } from '../test/fixtures';
import { setLang } from '../i18n/lang';

describe('lastValidDay', () => {
  it('a printed month is valid through its last day', () => {
    expect(lastValidDay({ expiresOn: '2027-02' })).toBe('2027-02-28');
    expect(lastValidDay({ expiresOn: '2028-02' })).toBe('2028-02-29');
    expect(lastValidDay({ expiresOn: '2026-12' })).toBe('2026-12-31');
  });
  it('an opened bottle ends N days after opening if that comes first', () => {
    expect(lastValidDay({ expiresOn: '2027-08', openedAt: '2026-12-10' }, 28)).toBe('2027-01-06');
    expect(lastValidDay({ expiresOn: '2026-12', openedAt: '2026-12-20' }, 28)).toBe('2026-12-31');
  });
});

describe('packageStatus', () => {
  const m = med('a');
  it('is still usable on the last day of the printed month', () => {
    expect(packageStatus(pkg('x', 'a', '2026-12'), m, '2026-12-31', 0).state).not.toBe('expired');
    expect(packageStatus(pkg('x', 'a', '2026-12'), m, '2027-01-01', 0).state).toBe('expired');
  });
  it('flags expiring within the window', () => {
    const s = packageStatus(pkg('x', 'a', '2027-01'), m, '2026-12-15', 60);
    expect(s.state).toBe('expiring');
    expect(s.daysLeft).toBe(47);
  });
  it('knows when the after-opening limit is what ends it', () => {
    const drops = med('d', { info: info({ form: 'eye-drops', shelfLifeAfterOpeningDays: 28 }) });
    const s = packageStatus(pkg('x', 'd', '2028-01', { openedAt: '2026-11-01' }), drops, '2026-12-15', 30);
    expect(s).toMatchObject({ state: 'expired', openedLimit: true, lastDay: '2026-11-28' });
  });
});

describe('bestPackage', () => {
  it('picks the valid box that expires first, skipping expired, empty and archived ones', () => {
    const m = med('a');
    const pkgs = [pkg('old', 'a', '2026-10'), pkg('empty', 'a', '2027-01', { quantity: 0 }), pkg('gone', 'a', '2027-02', { archived: 'used-up' }), pkg('late', 'a', '2028-01'), pkg('soon', 'a', '2027-03')];
    expect(bestPackage(pkgs, m, '2026-12-15')?.id).toBe('soon');
  });
});

it('formats expiry the way boxes print it, full dates in the UI language', () => {
  void setLang('pt');
  expect(formatExpiry('2027-08')).toBe('08/2027');
  expect(formatExpiry('2027-08-15')).toBe('15/08/2027');
  void setLang('en');
  expect(formatExpiry('2027-08')).toBe('08/2027');
  expect(formatExpiry('2027-08-15')).toBe('08/15/2027');
});
