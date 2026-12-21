import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildGoogleCalendarUrl } from './googleCalendar';
import { makeEvent } from '../test/fixtures';
import { setLang } from '../i18n/lang';

function parse(url: string) {
  const u = new URL(url);
  return { base: `${u.origin}${u.pathname}`, params: u.searchParams };
}

describe('buildGoogleCalendarUrl', () => {
  // Written against the Portuguese text; the English one is checked below.
  beforeEach(() => void setLang('pt'));
  afterEach(() => void setLang('en'));

  it('writes the details line in the person\'s language', () => {
    void setLang('en');
    const { params } = parse(buildGoogleCalendarUrl(makeEvent({})));
    expect(params.get('details')).toBe('https://example.com/sexta-jazz\n\nFound via Event Scout (source: gemini-search)');
  });

  it('builds a TEMPLATE link with title, details, location and a 2h slot in UTC', () => {
    const { base, params } = parse(
      buildGoogleCalendarUrl(makeEvent({ venue: 'CIC', startDate: '2026-09-25T23:00:00.000Z' }))
    );
    expect(base).toBe('https://calendar.google.com/calendar/render');
    expect(params.get('action')).toBe('TEMPLATE');
    expect(params.get('text')).toBe('Sexta Jazz');
    expect(params.get('details')).toBe('https://example.com/sexta-jazz\n\nEncontrado via Event Scout (fonte: gemini-search)');
    expect(params.get('location')).toBe('CIC, Florianópolis, SC');
    expect(params.get('dates')).toBe('20260925T230000Z/20260926T010000Z');
  });

  it('encodes special characters instead of breaking the query string', () => {
    const url = buildGoogleCalendarUrl(makeEvent({ title: 'Rock & Blues #1 ?=100%', venue: 'Bar "Zé"' }));
    expect(url).not.toContain('Rock & Blues');
    expect(url).not.toContain('#');
    const { params } = parse(url);
    expect(params.get('text')).toBe('Rock & Blues #1 ?=100%');
    expect(params.get('location')).toBe('Bar "Zé", Florianópolis, SC');
  });

  it('omits dates for undated events and location parts that are missing', () => {
    const { params } = parse(buildGoogleCalendarUrl(makeEvent({ startDate: null, venue: undefined, city: '', uf: 'SC' })));
    expect(params.has('dates')).toBe(false);
    expect(params.get('location')).toBe('SC');
  });

  it('omits location entirely when nothing is known', () => {
    const { params } = parse(buildGoogleCalendarUrl(makeEvent({ venue: undefined, city: '', uf: '' })));
    expect(params.has('location')).toBe(false);
  });
});
