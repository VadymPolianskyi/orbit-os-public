import { describe, expect, it } from 'vitest';
import { resolveActivePath, visiblePaths } from './paths';
import type { GoalPath } from '../types';

const path = (id: string, name: string, order: number): GoalPath => ({ id, name, order, createdAt: '2026-01-01T00:00:00.000Z' });
const main = path('main', 'Main', 0);
const work = path('w', 'Work', 2);
const sport = path('s', 'Sport', 1);
const on = (...ids: string[]) => ids.map((pathId) => ({ pathId }));
const ids = (ps: GoalPath[]) => ps.map((p) => p.id);

describe('visiblePaths', () => {
  it('drops the automatic Main once it is empty, and keeps tab order', () => {
    expect(ids(visiblePaths([main, work, sport], on('w')))).toEqual(['s', 'w']);
  });
  it('keeps Main while it has goals, when renamed, or when it is the only path', () => {
    expect(ids(visiblePaths([main, work], on('main')))).toEqual(['main', 'w']);
    expect(ids(visiblePaths([{ ...main, name: 'Home' }, work], []))).toEqual(['main', 'w']);
    expect(ids(visiblePaths([main], []))).toEqual(['main']);
  });
  it('keeps an empty path the user made', () => {
    expect(ids(visiblePaths([work, sport], on('w')))).toContain('s');
  });
});

describe('resolveActivePath', () => {
  const paths = [sport, work];
  it('opens on the first path with goals when nothing useful is remembered', () => {
    expect(resolveActivePath(paths, on('w'), null, false)?.id).toBe('w');
    expect(resolveActivePath(paths, on('w'), 'main', false)?.id).toBe('w'); // remembered, but gone
    expect(resolveActivePath(paths, on('w'), 's', false)?.id).toBe('w'); // remembered, but empty
  });
  it('respects the remembered path when it has goals, and an empty one just picked', () => {
    expect(resolveActivePath(paths, on('w', 's'), 'w', false)?.id).toBe('w');
    expect(resolveActivePath(paths, on('w'), 's', true)?.id).toBe('s');
  });
  it('copes with no goals and no paths', () => {
    expect(resolveActivePath(paths, [], null, false)?.id).toBe('s');
    expect(resolveActivePath([], [], null, false)).toBeNull();
  });
});
