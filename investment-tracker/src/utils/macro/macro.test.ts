import { describe, it, expect } from 'vitest';
import { currentAndLastChange, realRate } from './rates';
import { parseFocusAnnual, parseFocusMeeting, parseSgs } from './brazil';
import { parseBlsLevel, parseBlsYoY, parseEffr, parseTreasuryCsv } from './us';
import { brazilSignals, usSignals, walletMarket } from './signals';
import { COPOM_MEETINGS, FOMC_MEETINGS } from './calendars';

describe('currentAndLastChange', () => {
  const series = parseSgs([
    { data: '18/06/2026', valor: '14.25' },
    { data: '05/08/2026', valor: '14.25' },
    { data: '06/08/2026', valor: '14.00' },
    { data: '17/09/2026', valor: '13.75' },
    { data: '29/10/2026', valor: '13.75' },
    { data: '04/11/2026', valor: '13.50' }, // future-dated row: ignored
  ]);

  it('reads the latest past value and when it last moved', () => {
    expect(currentAndLastChange(series, '2026-10-29')).toEqual({ value: 13.75, date: '2026-10-29', lastChange: { since: '2026-09-17', delta: -0.25 } });
  });

  it('returns no change for a flat series and null for nothing in the past', () => {
    expect(currentAndLastChange(series.slice(0, 2), '2026-10-29')?.lastChange).toBeNull();
    expect(currentAndLastChange(series, '2026-01-01')).toBeNull();
  });
});

it('realRate uses the Fisher relation', () => {
  expect(realRate(13.75, 4.58)).toBeCloseTo(8.77, 2);
});

describe('BCB parsers', () => {
  it('sorts SGS rows and drops malformed ones', () => {
    expect(parseSgs([{ data: '02/01/2026', valor: '1' }, { data: '01/01/2026', valor: 'x' }, { data: '01/01/2026', valor: '2' }])).toEqual([
      { date: '2026-01-01', value: 2 },
      { date: '2026-01-02', value: 1 },
    ]);
    expect(parseSgs({ erro: 'x' })).toEqual([]);
  });

  it('reads Focus meeting and annual medians', () => {
    expect(parseFocusMeeting({ value: [{ Data: '2026-10-23', Mediana: 13.5, numeroRespondentes: 133 }] })).toEqual({ median: 13.5, surveyDate: '2026-10-23', respondents: 133 });
    expect(parseFocusMeeting({ value: [] })).toBeUndefined();
    const annual = parseFocusAnnual(
      {
        value: [
          { Indicador: 'IPCA', DataReferencia: '2026', Mediana: 5.19 },
          { Indicador: 'Selic', DataReferencia: '2027', Mediana: 11.75 },
          { Indicador: 'Selic', DataReferencia: '2027', Mediana: 12.0 }, // older survey
        ],
      },
      ['2026', '2027'],
    );
    expect(annual).toEqual([{ year: '2026', ipca: 5.19, selic: undefined }, { year: '2027', ipca: undefined, selic: 11.75 }]);
  });
});

describe('US parsers', () => {
  it('reads the fed funds target range and its last move', () => {
    const json = {
      refRates: [
        { effectiveDate: '2026-10-28', percentRate: 3.88, targetRateFrom: 3.75, targetRateTo: 4.0 },
        { effectiveDate: '2026-09-17', percentRate: 3.88, targetRateFrom: 3.75, targetRateTo: 4.0 },
        { effectiveDate: '2026-09-16', percentRate: 3.63, targetRateFrom: 3.5, targetRateTo: 3.75 },
      ],
    };
    expect(parseEffr(json, '2026-10-29')).toEqual({ from: 3.75, to: 4, effective: 3.88, date: '2026-10-28', lastChange: { since: '2026-09-17', delta: 0.25 } });
  });

  it('reads 3M/2Y/10Y from the Treasury CSV', () => {
    const header = 'Date,"1 Mo","3 Mo","2 Yr","10 Yr"';
    const rows = Array.from({ length: 25 }, (_, i) => `10/${String(29 - i).padStart(2, '0')}/2026,4.0,4.18,4.61,${(4.98 - i * 0.01).toFixed(2)}`);
    const y = parseTreasuryCsv([header, ...rows].join('\n'))!;
    expect(y).toMatchObject({ date: '2026-10-29', m3: 4.18, y2: 4.61, y10: 4.98 });
    expect(y.y10MonthAgo).toBeCloseTo(4.77);
    expect(parseTreasuryCsv('Date,"1 Mo"\n')).toBeUndefined();
  });

  it('computes CPI year over year and reads unemployment', () => {
    const series = (data: object[]) => ({ Results: { series: [{ data }] } });
    const cpi = series([
      { year: '2026', period: 'M09', value: '336.94' },
      { year: '2026', period: 'M13', value: '999' },
      { year: '2025', period: 'M09', value: '324.00' },
    ]);
    expect(parseBlsYoY(cpi)).toEqual({ value: 3.99, month: '2026-09' });
    expect(parseBlsYoY(series([{ year: '2026', period: 'M09', value: '1' }]))).toBeUndefined();
    expect(parseBlsLevel(series([{ year: '2026', period: 'M08', value: '4.1' }, { year: '2026', period: 'M09', value: '4.2' }]))).toEqual({ value: 4.2, month: '2026-09', prev: 4.1 });
  });
});

describe('walletMarket', () => {
  it('picks the market holding most of the value', () => {
    expect(walletMarket([{ symbol: 'PRIO3', currentValue: 500 }, { symbol: 'BRL', currentValue: 100 }, { symbol: 'AAPL', currentValue: 50 }])).toBe('BR');
    expect(walletMarket([{ symbol: 'VOO', currentValue: 500 }, { symbol: 'USD', currentValue: 100 }, { symbol: 'CPTS11', currentValue: 50 }])).toBe('US');
    expect(walletMarket([{ symbol: 'VWRA.L', currentValue: 10 }])).toBe('US');
    expect(walletMarket([{ symbol: 'EUR', currentValue: 10 }])).toBeNull();
    expect(walletMarket([])).toBeNull();
  });
});

describe('signals', () => {
  it('reads Brazil: next-meeting expectation, path, real rate, target band', () => {
    const texts = brazilSignals({
      selic: { value: 13.75, lastChange: null },
      nextCopom: COPOM_MEETINGS[6],
      focusNextMeeting: { median: 13.5, surveyDate: '2026-10-23', respondents: 133 },
      focusYear: [{ year: '2026', selic: 13.25 }, { year: '2027', selic: 11.75 }],
      ipca12m: { value: 4.58, month: '2026-09' },
      realRate: 8.77,
    }).map((s) => s.text);
    expect(texts[0]).toBe('Focus survey expects a 25 bp cut to 13.50% at the next Copom.');
    expect(texts[1]).toContain('11.75% by end-2027');
    expect(texts[2]).toContain('very restrictive');
    expect(texts[3]).toContain('above the 4.5% ceiling');
  });

  it('reads the US: 2Y vs policy rate, curve, inflation, jobs', () => {
    const signals = usSignals({
      fedFunds: { from: 3.75, to: 4, effective: 3.88, date: '2026-10-28', lastChange: null },
      nextFomc: FOMC_MEETINGS[7],
      yields: { date: '2026-10-29', m3: 4.18, y2: 4.61, y10: 4.4 },
      coreCpiYoY: { value: 3.1, month: '2026-09' },
      unemployment: { value: 4.4, month: '2026-09', prev: 4.1 },
    });
    expect(signals.map((s) => s.tone)).toEqual(['up', 'caution', 'caution', 'caution']);
    expect(signals[1].text).toContain('inverted');
  });
});
