import { describe, it, expect, afterAll } from 'vitest';
import { setLang } from '../../i18n/lang';
import { t } from '../../i18n';
import { NAV } from './nav';
import { shortMonthLabel, takeTitle } from '../../selectors/caixinhaSelectors';

describe('half A labels follow the language', () => {
  afterAll(() => { void setLang('pt'); });

  it('nav labels', async () => {
    const insights = NAV.find((n) => n.to === '/insights')!;
    await setLang('en');
    expect(t(NAV[0].label)).toBe('Dashboard');
    await setLang('pt');
    expect(t(insights.label)).toBe('Insights');
    expect(t('layout.nav.savings')).toBe('Poupança');
  });

  it('caixinha fatura titles and month labels', async () => {
    const take = { cardId: 'c', year: 2027, month: 1, amount: 1, slices: [] } as unknown as Parameters<typeof takeTitle>[0];
    await setLang('pt');
    expect(shortMonthLabel(2027, 1)).toBe('jan/27');
    expect(takeTitle(take)).toBe('Fatura de jan/27');
    await setLang('en');
    expect(takeTitle(take)).toBe(`${shortMonthLabel(2027, 1)} bill`);
  });
});
