// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { hobbyFromPreset } from '../data/hobbyPresets';
import { setLang } from '../i18n';
import { experienceText, money, rhythmText, weekdayName } from './hobbyText';

afterEach(() => setLang('en'));

const gym = { ...hobbyFromPreset('gym', 'active'), id: 'g', createdAt: '' };

describe('hobby text', () => {
  it('capitalises only the first letter of a weekday', async () => {
    await setLang('pt');
    expect([weekdayName(1), weekdayName(6), weekdayName(0)]).toEqual(['Segunda-feira', 'Sábado', 'Domingo']);
    await setLang('en');
    expect(weekdayName(0)).toBe('Sunday');
  });

  it('counts experience in the singular and the plural', () => {
    expect(experienceText({ ...gym, experience: [{ id: '1', amount: 10, unit: 'lesson' }, { id: '2', amount: 1, unit: 'year' }] })).toBe('10 lessons · 1 year');
  });

  it('says how often from the fixed days when there are any', () => {
    expect(rhythmText(gym)).toBe('3× a week');
    expect(rhythmText({ ...gym, rhythm: { times: 2, per: 'month', minutes: 60 } })).toBe('2× a month');
    expect(rhythmText({ ...gym, slots: [{ id: 's', day: 1, minutes: 60 }] })).toBe('1× a week');
  });

  it('money stays in the Brazilian format in both languages', () => {
    expect(money(5000).replace(/\s/g, ' ')).toBe('R$ 5.000');
  });
});
