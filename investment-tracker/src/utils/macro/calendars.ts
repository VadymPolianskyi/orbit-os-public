// Central-bank meeting calendars. Neither the BCB nor the Fed publishes its
// schedule through a keyless, CORS-enabled API, and both fix it a year ahead,
// so the dates live here. Each entry is the meeting's last day — the day the
// decision is announced (Copom after 18:30 BRT, FOMC at 14:00 ET).
//
// Sources, checked 2026-10-29:
//   FOMC 2026–2027: federalreserve.gov/monetarypolicy/fomccalendars.htm
//     (2027 dates are "tentative until confirmed at the meeting immediately preceding it").
//   Copom 2026: BCB calendar; Copom 2027: published by the BCB on 2026-06-23.
// Add the next year's dates when they are announced (usually mid-year). When
// the list runs out, `nextMeeting` returns null and the card says so.

export interface Meeting {
  /** First day of the two-day meeting (ISO). */
  start: string;
  /** Decision day (ISO). */
  end: string;
  /** FOMC only: meeting comes with a Summary of Economic Projections (dot plot). */
  projections?: boolean;
}

const m = (start: string, end: string, projections?: boolean): Meeting => ({ start, end, ...(projections ? { projections } : {}) });

export const COPOM_MEETINGS: Meeting[] = [
  m('2026-01-27', '2026-01-28'),
  m('2026-03-17', '2026-03-18'),
  m('2026-04-28', '2026-04-29'),
  m('2026-06-16', '2026-06-17'),
  m('2026-08-04', '2026-08-05'),
  m('2026-09-15', '2026-09-16'),
  m('2026-11-03', '2026-11-04'),
  m('2026-12-08', '2026-12-09'),
  m('2027-01-26', '2027-01-27'),
  m('2027-03-16', '2027-03-17'),
  m('2027-04-27', '2027-04-28'),
  m('2027-06-15', '2027-06-16'),
  m('2027-08-03', '2027-08-04'),
  m('2027-09-21', '2027-09-22'),
  m('2027-10-26', '2027-10-27'),
  m('2027-12-07', '2027-12-08'),
];

export const FOMC_MEETINGS: Meeting[] = [
  m('2026-01-27', '2026-01-28'),
  m('2026-03-17', '2026-03-18', true),
  m('2026-04-28', '2026-04-29'),
  m('2026-06-16', '2026-06-17', true),
  m('2026-07-28', '2026-07-29'),
  m('2026-09-15', '2026-09-16', true),
  m('2026-10-27', '2026-10-28'),
  m('2026-12-08', '2026-12-09', true),
  m('2027-01-26', '2027-01-27'),
  m('2027-03-16', '2027-03-17', true),
  m('2027-04-27', '2027-04-28'),
  m('2027-06-08', '2027-06-09', true),
  m('2027-07-27', '2027-07-28'),
  m('2027-09-14', '2027-09-15', true),
  m('2027-10-26', '2027-10-27'),
  m('2027-12-07', '2027-12-08', true),
];

/** The first meeting whose decision day is today or later. */
export function nextMeeting(meetings: Meeting[], todayISO: string): Meeting | null {
  return meetings.find((mt) => mt.end >= todayISO) ?? null;
}

/**
 * The Focus survey names Copom meetings "R<n>/<year>" — the n-th meeting of
 * that year. Derived from the calendar so the survey's expectation for the
 * *next* meeting can be looked up.
 */
export function copomMeetingCode(meeting: Meeting): string {
  const year = meeting.end.slice(0, 4);
  const index = COPOM_MEETINGS.filter((mt) => mt.end.startsWith(year)).findIndex((mt) => mt.end === meeting.end);
  return `R${index + 1}/${year}`;
}
