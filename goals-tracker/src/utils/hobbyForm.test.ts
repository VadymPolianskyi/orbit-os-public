import { describe, expect, it } from 'vitest';
import { hobbyFromPreset, PRESET_KEYS } from '../data/hobbyPresets';
import { fromDraft, newBlockerRow, newExperienceRow, positive, toDraft, webLink } from './hobbyForm';

describe('positive', () => {
  it.each([['10', 10], ['1,5', 1.5], [' 2 ', 2], ['', undefined], ['0', undefined], ['-3', undefined], ['abc', undefined]])('%j → %s', (text, n) => {
    expect(positive(text)).toBe(n);
  });
});

describe('the form draft', () => {
  it('every catalog hobby survives a trip through the form unchanged', () => {
    for (const key of PRESET_KEYS) {
      const data = hobbyFromPreset(key, 'try');
      expect(JSON.parse(JSON.stringify(fromDraft(toDraft(data))))).toEqual(JSON.parse(JSON.stringify(data)));
    }
  });

  it('keeps slots, experience and blockers with their ids', () => {
    const data = {
      ...hobbyFromPreset('sailing', 'return'),
      slots: [{ id: 's', day: 6, time: '09:00', minutes: 120 }],
      experience: [{ id: 'e', amount: 10, unit: 'lesson' as const, when: '2024', note: undefined }],
      blockers: [{ id: 'b', title: 'Find a school', done: true, cost: 300 }],
    };
    expect(fromDraft(toDraft(data))).toMatchObject({ slots: data.slots, experience: data.experience, blockers: data.blockers });
  });

  it('drops rows left blank and falls back to once an hour long', () => {
    const d = { ...toDraft(hobbyFromPreset('gym', 'active')), times: '', minutes: '', experience: [newExperienceRow()], blockers: [newBlockerRow()], level: '  ' };
    expect(fromDraft(d)).toMatchObject({ rhythm: { times: 1, minutes: 60 }, experience: [], blockers: [], level: undefined });
  });
});

describe('where it is done and when it starts', () => {
  it('a start date is kept only while the hobby is waiting', () => {
    const d = { ...toDraft(hobbyFromPreset('dance', 'try')), startsOn: '2027-02-01', school: { name: ' Studio ', program: '', link: '', contact: '' } };
    expect(fromDraft(d)).toMatchObject({ startsOn: '2027-02-01', school: { name: 'Studio' } });
    expect(fromDraft({ ...d, status: 'active' })).toMatchObject({ startsOn: undefined, later: undefined });
  });

  it.each([
    ['example.com/club', 'https://example.com/club'],
    ['http://example.com', 'http://example.com/'],
    ['javascript:alert(1)', null],
    ['data:text/html,x', null],
    ['ask Ana', null],
    ['', null],
  ])('%j opens as %j', (typed, href) => {
    expect(webLink(typed)).toBe(href);
  });
});
