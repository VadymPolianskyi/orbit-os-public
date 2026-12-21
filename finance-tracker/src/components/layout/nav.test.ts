import { describe, expect, it } from 'vitest';
import { NAV, TABS, activeNav } from './nav';

describe('activeNav', () => {
  it('matches the root only exactly, so every other page is not the home tab', () => {
    expect(activeNav('/')?.to).toBe('/');
    expect(activeNav('/insights/category/cat-casa')?.to).not.toBe('/');
  });

  it('matches a page under a section to that section', () => {
    expect(activeNav('/insights/category/cat-casa')?.label).toBe('layout.nav.insights');
  });

  it('matches nothing for an unknown path', () => {
    expect(activeNav('/nope')).toBeUndefined();
  });
});

describe('TABS', () => {
  it('are four pages of the menu, starting at the home page', () => {
    expect(TABS).toHaveLength(4);
    expect(TABS[0].to).toBe('/');
    for (const tab of TABS) expect(NAV.map((n) => n.to)).toContain(tab.to);
  });
});
