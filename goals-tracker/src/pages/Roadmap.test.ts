// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The theme is read when the module loads, so this has to exist before the imports run.
vi.hoisted(() => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Roadmap } from './Roadmap';
import { leaveOpenGoal } from '../components/layout/nav';
import { useGoalStore } from '../store/goalStore';
import { useNavStore } from '../store/navStore';
import type { Goal, SubGoal } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

const at = '2026-01-01T00:00:00.000Z';
const goal = (id: string, pathId: string, priority: number): Goal => ({ id, title: `Goal ${id}`, pathId, priority, createdAt: at });
const sub = (id: string, goalId: string, order: number, extra: Partial<SubGoal> = {}): SubGoal => ({ id, goalId, title: `Step ${id}`, order, createdAt: at, ...extra });

let root: Root;
let host: HTMLElement;
const panel = () => host.querySelector('[data-map-panel]');
const node = (id: string) => host.querySelector<HTMLElement>(`[data-map-node="${id}"]`)!;
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)!;
const click = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const escape = () => act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
const stepOf = (id: string) => useGoalStore.getState().subGoals.find((s) => s.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useNavStore.setState({ view: 'map', pathId: 'main', pathChosen: false, focusId: null, selectedId: null, panelExpanded: false });
  useGoalStore.setState({
    paths: [{ id: 'main', name: 'Main', order: 0, createdAt: at }, { id: 'w', name: 'Work', order: 1, createdAt: at }],
    goals: [goal('g1', 'w', 0), goal('g2', 'w', 1)],
    subGoals: [sub('a', 'g1', 0), sub('b', 'g1', 1, { dependsOn: ['a'] }), sub('c', 'g1', 2)],
    tasks: [],
    timeEntries: [],
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(createElement(Roadmap)));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const openG1 = () => {
  click(node('g1'));
  click(node('g1'));
};

describe('the path the roadmap opens on', () => {
  it('is one with goals, and the empty automatic Main has no tab', () => {
    expect([...host.querySelectorAll('[role=tab]')].map((el) => el.textContent)).toEqual(['Work2']);
    expect(node('g1')).toBeTruthy();
  });
});

describe('the details panel', () => {
  it('does not come up by itself when a goal is opened, even right after its panel was expanded', () => {
    click(node('g1'));
    click(button('Show details'));
    click(node('g1'));
    expect(node('a')).toBeTruthy();
    expect(panel()).toBeNull();
    click(node('a'));
    expect(button('Show details').getAttribute('aria-expanded')).toBe('false');
  });

  it('closes with its button, with Esc and with a tap on the empty map', () => {
    openG1();
    const ways: [string, () => void][] = [
      ['button', () => click(button('Close'))],
      ['Esc', escape],
      ['empty map', () => click(node('a').parentElement!)],
    ];
    for (const [way, close] of ways) {
      click(node('a'));
      expect(panel(), way).not.toBeNull();
      close();
      expect(panel(), way).toBeNull();
    }
  });

  it('follows swipes: up for everything, down to fold it, down again to close', () => {
    openG1();
    click(node('a'));
    const swipe = (dy: number) => {
      const bar = panel()!.firstElementChild!;
      act(() => {
        bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 500 }));
        bar.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: 500 + dy }));
      });
    };
    swipe(-80);
    expect(button('Show less')).toBeTruthy();
    swipe(80);
    expect(button('Show details').getAttribute('aria-expanded')).toBe('false');
    swipe(10); // a tap, not a swipe
    expect(panel()).not.toBeNull();
    swipe(80);
    expect(panel()).toBeNull();
  });

  it('shows the details straight away, with nothing to close, for a step with nothing beneath it', () => {
    openG1();
    click(node('a'));
    click(node('a'));
    expect(panel()?.textContent).toContain('Step a');
    expect(button('Close')).toBeUndefined();
  });
});

describe('getting around', () => {
  it('steps to the next goal of the path, and up again with Esc', () => {
    openG1();
    click(button('Next: Goal g2'));
    expect(useNavStore.getState().focusId).toBe('g2');
    escape();
    expect(useNavStore.getState().focusId).toBeNull();
  });

  it('"Roadmap" in the menu leaves an open goal', () => {
    openG1();
    act(() => leaveOpenGoal('/'));
    expect(node('g2')).toBeTruthy();
    expect(panel()).toBeNull();
  });
});

describe('connecting steps', () => {
  const connect = (from: string, to: string) => {
    if (!panel()?.textContent?.includes(`Step ${from}`)) click(node(from));
    click(button('Connect to the step after it'));
    click(node(to));
  };
  it('adds the link, removes it the second time, and refuses a loop', () => {
    openG1();
    connect('b', 'c');
    expect(stepOf('c').dependsOn).toEqual(['b']);
    connect('c', 'a'); // a → b → c already
    expect(stepOf('a').dependsOn).toBeUndefined();
    escape(); // still choosing
    connect('b', 'c');
    expect(stepOf('c').dependsOn).toBeUndefined();
  });
});

describe('tidy up', () => {
  it('works on the path too: a dragged goal goes back on its step', () => {
    act(() => useGoalStore.getState().updateGoal('g2', { pathOffset: { fx: 0, dy: 40 } }));
    click(button('Tidy up'));
    expect(useGoalStore.getState().goals.find((g) => g.id === 'g2')!.pathOffset).toBeUndefined();
  });

  it('lines up nudged steps and leaves the rest alone', () => {
    act(() => useGoalStore.getState().updateSubGoal('b', { flowOffset: { dx: 20, dy: -15, o: 'h' } }));
    openG1();
    const before = stepOf('c');
    click(button('Tidy up'));
    expect(stepOf('b').flowOffset).toBeUndefined();
    expect(stepOf('c')).toEqual(before);
  });
});
