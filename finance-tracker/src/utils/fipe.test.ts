import { describe, it, expect } from 'vitest';
import { fipePath, mergeQuote, parseFipeValue } from './fipe';

describe('fipe', () => {
  it('parses the API price text to centavos', () => {
    expect(parseFipeValue('R$ 109.104,00')).toBe(10910400);
    expect(parseFipeValue('')).toBe(0);
  });

  it('builds the model path', () => {
    expect(fipePath({ fipe: { brand: '25', model: '7151', year: '2021-5' } } as never)).toBe('25/modelos/7151/anos/2021-5');
    expect(fipePath({} as never)).toBeNull();
  });

  it('keeps one history point per reference month', () => {
    const q = (reference: string, value: number) => ({ value, reference, code: 'c', model: 'm', fetchedAt: '2026-12-04T00:00:00Z' });
    let e = mergeQuote(null, q('novembro de 2026', 110000));
    e = mergeQuote(e, q('dezembro de 2026', 109104));
    e = mergeQuote(e, q('dezembro de 2026', 109200));
    expect(e.history).toEqual([
      { reference: 'novembro de 2026', value: 110000 },
      { reference: 'dezembro de 2026', value: 109200 },
    ]);
    expect(e.latest.value).toBe(109200);
  });
});
