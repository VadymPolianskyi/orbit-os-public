import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from '../i18n';
import { formatMonthLabel } from './dateUtils';

afterEach(() => setLang('en'));

describe('formatMonthLabel', () => {
  it('names the month in the language of the person', () => {
    setLang('en');
    expect(formatMonthLabel('2026-09')).toBe('September 2026');
    setLang('pt');
    expect(formatMonthLabel('2026-09')).toBe('setembro de 2026');
  });
});
