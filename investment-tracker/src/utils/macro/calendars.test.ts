import { describe, it, expect } from 'vitest';
import { COPOM_MEETINGS, FOMC_MEETINGS, copomMeetingCode, nextMeeting } from './calendars';

describe('meeting calendars', () => {
  it('are sorted, with start before end', () => {
    for (const list of [COPOM_MEETINGS, FOMC_MEETINGS]) {
      for (let i = 0; i < list.length; i++) {
        expect(list[i].start < list[i].end).toBe(true);
        if (i > 0) expect(list[i - 1].end < list[i].start).toBe(true);
      }
    }
  });

  it('has eight meetings a year', () => {
    for (const list of [COPOM_MEETINGS, FOMC_MEETINGS]) {
      for (const year of ['2026', '2027']) expect(list.filter((m) => m.end.startsWith(year))).toHaveLength(8);
    }
  });
});

describe('nextMeeting', () => {
  it('counts the decision day itself as upcoming', () => {
    expect(nextMeeting(FOMC_MEETINGS, '2026-10-28')?.end).toBe('2026-10-28');
    expect(nextMeeting(FOMC_MEETINGS, '2026-10-29')?.end).toBe('2026-12-09');
    expect(nextMeeting(COPOM_MEETINGS, '2026-10-29')?.end).toBe('2026-11-04');
  });

  it('returns null once the calendar runs out', () => {
    expect(nextMeeting(COPOM_MEETINGS, '2028-01-01')).toBeNull();
  });
});

describe('copomMeetingCode', () => {
  it('names a meeting the way the Focus survey does', () => {
    expect(copomMeetingCode(COPOM_MEETINGS[0])).toBe('R1/2026');
    expect(copomMeetingCode(nextMeeting(COPOM_MEETINGS, '2026-10-29')!)).toBe('R7/2026');
    expect(copomMeetingCode(nextMeeting(COPOM_MEETINGS, '2027-01-01')!)).toBe('R1/2027');
  });
});
