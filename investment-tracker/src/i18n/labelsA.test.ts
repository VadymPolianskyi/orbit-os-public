// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from './lang';
import { INSTRUMENT_LABELS, instrumentLabel, sectorLabel } from '../utils/assetCategories';
import { cryptoCategoryLabel } from '../utils/cryptoCategories';
import { incomeKindLabel, shortMonthTick } from '../components/assets/assetLabels';
import { bundledPtDescription, referenceLabel } from '../components/assets/descriptionLang';
import { CURATED_PROFILES } from '../data/assetProfiles';
import { CURATED_PROFILES_PT } from '../data/assetProfilesPt';

afterEach(() => setLang('en'));

describe('stored values shown in the current language', () => {
  it('labels instruments, sectors, crypto categories and income kinds', () => {
    setLang('en');
    expect(instrumentLabel('Stock')).toBe('Stocks');
    expect(incomeKindLabel('Interest')).toBe('Interest');
    setLang('pt');
    expect(instrumentLabel('Stock')).toBe('Ações');
    expect(INSTRUMENT_LABELS.Stock).toBe('Ações');
    expect(incomeKindLabel('Interest')).toBe('Juros');
    expect(shortMonthTick('2026-03')).toMatch(/^mar.* 26$/);
  });

  it('falls back to the stored text for a value it does not know', () => {
    setLang('pt');
    expect(sectorLabel('My own sector')).toBe('My own sector');
    expect(cryptoCategoryLabel('Something new')).toBe('Something new');
    expect(referenceLabel('Investor relations')).toBe('Investor relations');
    expect(referenceLabel('Official site')).toBe('Site oficial');
  });
});

describe('bundledPtDescription', () => {
  it('gives the Portuguese text while the English one is still the bundled one', () => {
    expect(bundledPtDescription({ symbol: 'AAPL', descriptionEn: CURATED_PROFILES.AAPL.en })).toBe(CURATED_PROFILES_PT.AAPL);
    expect(bundledPtDescription({ symbol: 'AAPL', descriptionEn: '' })).toBe(CURATED_PROFILES_PT.AAPL);
  });

  it('gives nothing once the person wrote their own description, or for an unknown symbol', () => {
    expect(bundledPtDescription({ symbol: 'AAPL', descriptionEn: 'My notes on Apple' })).toBeNull();
    expect(bundledPtDescription({ symbol: 'NOPE', descriptionEn: '' })).toBeNull();
  });
});
