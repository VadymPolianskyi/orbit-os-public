import { describe, expect, it } from 'vitest';
import { FRAME_ORDER, framesToStart, type FrameApp } from './frameQueue';

const set = (...apps: FrameApp[]) => new Set<FrameApp>(apps);

describe('framesToStart', () => {
  it('home page: two apps at a time, the headline numbers first', () => {
    expect([...framesToStart(set(), set(), 'dashboard')]).toEqual(['finance', 'investment']);
    expect([...framesToStart(set('finance', 'investment'), set('finance'), 'dashboard')]).toEqual(['finance', 'investment', 'goals']);
  });

  it('an open app starts alone and the rest wait for it', () => {
    expect([...framesToStart(set(), set(), 'fitness')]).toEqual(['fitness']);
    expect([...framesToStart(set('fitness'), set('fitness'), 'fitness')]).toEqual(['fitness', 'finance', 'investment']);
  });

  it('opening an app that is still waiting its turn starts it at once', () => {
    expect(framesToStart(set('finance', 'investment'), set(), 'saude').has('saude')).toBe(true);
  });

  it('never stops a running app, and ends with all of them running', () => {
    let started = set();
    for (let i = 0; i < 5; i++) started = framesToStart(started, started, 'events');
    expect([...started].sort()).toEqual([...FRAME_ORDER].sort());
  });
});
