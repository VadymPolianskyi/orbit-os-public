import { describe, expect, it } from 'vitest';
import { STATUSES, STATUS_META, statusLabel } from './status';
import { setLang } from '../i18n/lang';

describe('status metadata', () => {
  it('lists the lifecycle in order, matching the server VALID_STATUSES', () => {
    expect(STATUSES).toEqual(['interested', 'going', 'visited', 'dismissed']);
  });

  it('has a label, icon and color for every status', () => {
    for (const s of STATUSES) {
      expect(STATUS_META[s].labelKey).toBe(`status.${s}`);
      expect(STATUS_META[s].icon).toBeTruthy();
      expect(STATUS_META[s].color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('statusLabel', () => {
  it('translates the stored status at display time, in both languages', () => {
    void setLang('pt');
    expect(statusLabel('interested')).toBe('Quero ir');
    expect(statusLabel('dismissed')).toBe('Não tenho interesse');
    void setLang('en');
    expect(statusLabel('interested')).toBe('Want to go');
    expect(statusLabel('visited')).toBe('Went');
    expect(statusLabel('weird')).toBe('weird');
  });
});
