import { describe, it, expect } from 'vitest';
import { onRouteReport, type PendingOpen } from './pendingOpen';

const p: PendingOpen = { app: 'finance', path: '/spending?add=1', at: 1_000, resent: 0 };

describe('onRouteReport — a quick action reaches an app that was still booting', () => {
  it('nothing pending, or another app reporting: nothing to do', () => {
    expect(onRouteReport(null, 'finance', '/', 2_000)).toBe('none');
    expect(onRouteReport(p, 'fitness', '/', 2_000)).toBe('none');
  });

  it('the app reports the asked page: done', () => {
    expect(onRouteReport(p, 'finance', '/spending', 2_000)).toBe('done');
  });

  it('the app reports another page (its first route after booting): resend', () => {
    expect(onRouteReport(p, 'finance', '/', 2_000)).toBe('resend');
  });

  it('gives up after a couple of resends or 20 s', () => {
    expect(onRouteReport({ ...p, resent: 2 }, 'finance', '/', 2_000)).toBe('done');
    expect(onRouteReport(p, 'finance', '/', 1_000 + 20_001)).toBe('done');
  });
});
