import { describe, it, expect } from 'vitest';
import { performanceRows } from './benchmarkSelectors';

const series = { a: [100, 110, 121, 133.1].map((value, i) => ({ date: `2026-01-0${i + 1}`, value })) };
const at = (rows: ReturnType<typeof performanceRows>, date: string) => rows.find((r) => r.date === date)!.a as number;

describe('performanceRows', () => {
  it('"beginning": the same date shows the same number whatever the window', () => {
    const all = performanceRows(series, null, 'beginning');
    const cropped = performanceRows(series, '2026-01-03', 'beginning');
    expect(at(cropped, '2026-01-04')).toBeCloseTo(at(all, '2026-01-04'));
    expect(at(all, '2026-01-04')).toBeCloseTo(33.1);
  });
  it('"period": each window starts at 0 and so differs by window', () => {
    const cropped = performanceRows(series, '2026-01-03', 'period');
    expect(at(cropped, '2026-01-03')).toBe(0);
    expect(at(cropped, '2026-01-04')).toBeCloseTo(10);
  });
});
