// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { viewLabel, isListView, rememberLastView, lastView, saveScroll, savedScroll } from './navMemory';

const names: Record<string, string> = { xp: 'XP', nu: 'NuBank' };
const walletName = (id: string) => names[id];

describe('viewLabel', () => {
  it('names the class page and the wallet tab it was on', () => {
    expect(viewLabel('/stocks', walletName)).toBe('Stocks');
    expect(viewLabel('/stocks?wallet=xp', walletName)).toBe('Stocks · XP');
    expect(viewLabel('/cash?wallet=nu&pot=car', walletName)).toBe('Cash · NuBank');
  });

  it('ignores a wallet that no longer exists and names other pages', () => {
    expect(viewLabel('/crypto?wallet=gone', walletName)).toBe('Crypto');
    expect(viewLabel('/dividends', walletName)).toBe('Passive income');
    expect(viewLabel('/somewhere', walletName)).toBe('Back');
  });
});

describe('memory', () => {
  beforeEach(() => sessionStorage.clear());

  it('treats only asset pages as non-list views', () => {
    expect(isListView('/asset/asset-27')).toBe(false);
    expect(isListView('/stocks')).toBe(true);
  });

  it('remembers the last view and scroll per history entry', () => {
    expect(lastView()).toBeNull();
    rememberLastView('/stocks?wallet=xp');
    expect(lastView()).toBe('/stocks?wallet=xp');
    saveScroll('k1', 840);
    expect(savedScroll('k1')).toBe(840);
    expect(savedScroll('k2')).toBeNull();
  });
});
