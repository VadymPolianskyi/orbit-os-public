import { it, expect } from 'vitest';
import { parseBodyProfile, bodyChanges } from './bodyProfile';
import { ME } from '../test/fixtures';

it('keeps only valid body fields', () => {
  expect(parseBodyProfile({ weightKg: 81.4, heightCm: 0, gender: 'x', birthYear: 1992, weightDate: '2026-12-12', extra: 1 })).toEqual({ weightKg: 81.4, birthYear: 1992, weightDate: '2026-12-12' });
  expect(parseBodyProfile(null)).toBeNull();
});

it('reports only what changed', () => {
  expect(bodyChanges(ME, { weightKg: 82, birthYear: 1992 })).toEqual({});
  expect(bodyChanges(ME, { weightKg: 80.5, heightCm: 181 })).toEqual({ weightKg: 80.5, heightCm: 181 });
});
