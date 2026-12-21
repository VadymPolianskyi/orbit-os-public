import { describe, it, expect } from 'vitest';
import { bandLabels } from './bandLabels';

const rows = Array.from({ length: 20 }, (_, i) => ({ date: `d${i}`, big: 100, tiny: 1 }));
const valueOf = (r: Record<string, unknown>, c: string) => r[c] as number;

describe('bandLabels', () => {
  it('labels a thick band at its vertical centre and skips a thin one', () => {
    const out = bandLabels(rows, ['big', 'tiny'], valueOf, 101, 200);
    expect(out.map((l) => l.cls)).toEqual(['big']);
    expect(out[0].y).toBe(50);
  });
  it('stacks: the second class is centred above the first', () => {
    const out = bandLabels(rows, ['tiny', 'big'], valueOf, 101, 200);
    expect(out.find((l) => l.cls === 'big')!.y).toBeCloseTo(1 + 50);
  });
});
