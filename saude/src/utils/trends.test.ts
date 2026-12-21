import { describe, it, expect } from 'vitest';
import { changeInDoc, formatLabValue, historyRows, labSeries, outOfRange } from './trends';
import type { MedicalDocument } from '../types';
import { L } from '../test/fixtures';

const doc = (id: string, date: string, ldl: number, personId = 'p1'): MedicalDocument => ({
  id, personId, date, files: [], type: 'lab', tags: [], uploadedAt: `${date}T10:00:00Z`,
  ai: { summary: L('x'), model: 'm', readAt: date, labResults: [{ analyteKey: 'ldl-cholesterol', label: L('LDL'), value: ldl, unit: 'mg/dL', refHigh: 130, flag: ldl > 130 ? 'high' : 'normal' }, { analyteKey: 'urine-color', label: L('Cor'), value: 'amarelo' }] },
});

it('groups numeric lab values per analyte, oldest first, per person', () => {
  const s = labSeries([doc('b', '2026-06-01', 128), doc('a', '2025-11-01', 142), doc('c', '2026-11-01', 115), doc('w', '2026-01-01', 90, 'p2')], 'p1');
  expect(s).toHaveLength(1);
  expect(s[0].points.map((p) => p.value)).toEqual([142, 128, 115]);
  expect(s[0].refHigh).toBe(130);
});

it('counts out-of-range values', () => {
  expect(outOfRange(doc('a', '2026-01-01', 142))).toBe(1);
});

describe('labSeries order', () => {
  const lab = (id: string, date: string, results: { analyteKey: string; value: number; flag?: 'high' | 'low' | 'normal' }[]) =>
    ({ id, personId: 'p1', files: [], type: 'lab', tags: [], date, uploadedAt: `${date}T10:00:00Z`, ai: { summary: { pt: '', uk: '', en: '' }, model: 'code:lab-pdf', readAt: '', labResults: results.map((r) => ({ ...r, label: { pt: r.analyteKey, uk: r.analyteKey, en: r.analyteKey } })) } }) as MedicalDocument;

  it('puts series whose latest value is out of range first (they used to sort by key only)', () => {
    const s = labSeries(
      [
        lab('a', '2026-08-12', [{ analyteKey: 'alt', value: 29 }, { analyteKey: 'testosterone-total', value: 427, flag: 'normal' }, { analyteKey: 'iron', value: 150 }]),
        lab('b', '2026-10-26', [{ analyteKey: 'alt', value: 24 }, { analyteKey: 'testosterone-total', value: 1023, flag: 'high' }]),
      ],
      'p1'
    );
    expect(s.map((x) => x.analyteKey)).toEqual(['testosterone-total', 'alt', 'iron']);
  });
});

it('formats lab values for the reader (they showed as "5.55" and "251000" in pt-BR)', () => {
  expect(formatLabValue(5.55, 'pt-BR')).toBe('5,55');
  expect(formatLabValue(251000, 'pt-BR')).toBe('251.000');
  expect(formatLabValue(251000, 'en-US')).toBe('251,000');
  expect(formatLabValue('> 90', 'pt-BR')).toBe('> 90');
});

describe('measure history', () => {
  const series = {
    analyteKey: 'testosterone-total',
    label: L('Testosterona total'),
    unit: 'ng/dL',
    refLow: 259,
    refHigh: 816,
    points: [
      { date: '2026-03-01', value: 500, docId: 'x' },
      { date: '2026-08-12', value: 427, docId: 'a', flag: 'normal' as const },
      { date: '2026-10-26', value: 1023, docId: 'b', flag: 'high' as const },
    ],
  };

  it('lists values newest first with the change since the exam before', () => {
    const rows = historyRows(series);
    expect(rows.map((r) => [r.date, r.value, r.change, r.changePct])).toEqual([
      ['2026-10-26', 1023, 596, 140],
      ['2026-08-12', 427, -73, -15],
      ['2026-03-01', 500, undefined, undefined],
    ]);
  });

  it('finds the change a document made, and none for the first exam', () => {
    expect(changeInDoc(series, 'b')).toMatchObject({ change: 596, changePct: 140 });
    expect(changeInDoc(series, 'x')).toBeUndefined();
    expect(changeInDoc(undefined, 'b')).toBeUndefined();
  });

  it('keeps decimals exact (no 0.30000000000000004)', () => {
    const s = { ...series, points: [{ date: '2026-01-01', value: 0.1, docId: 'p' }, { date: '2026-02-01', value: 0.4, docId: 'q' }] };
    expect(historyRows(s)[0].change).toBe(0.3);
  });
});
