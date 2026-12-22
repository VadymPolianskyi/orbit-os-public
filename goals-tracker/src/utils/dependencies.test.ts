import { describe, expect, it } from 'vitest';
import { candidateDependencies, connectedIds, dependencyOptions, dependentsClosure, findDependencyCycle, nextUp, orderByDependencies } from './dependencies';

const g = (id: string, ...dependsOn: string[]) => ({ id, dependsOn: dependsOn.length ? dependsOn : undefined });

describe('dependentsClosure', () => {
  it('finds direct and transitive dependents only', () => {
    // c → b → a ; d → a ; e is unrelated
    const goals = [g('a'), g('b', 'a'), g('c', 'b'), g('d', 'a'), g('e')];
    expect([...dependentsClosure(goals, 'a')].sort()).toEqual(['b', 'c', 'd']);
    expect([...dependentsClosure(goals, 'b')]).toEqual(['c']);
    expect([...dependentsClosure(goals, 'e')]).toEqual([]);
  });

  it('terminates on a loop', () => {
    expect([...dependentsClosure([g('a', 'b'), g('b', 'a')], 'a')].sort()).toEqual(['a', 'b']);
  });
});

describe('candidateDependencies', () => {
  const goals = [g('a'), g('b', 'a'), g('c', 'b'), g('d'), g('e')];

  it('excludes the goal itself and everything that already waits on it', () => {
    expect(candidateDependencies(goals, 'a').map((x) => x.id)).toEqual(['d', 'e']);
    expect(candidateDependencies(goals, 'b').map((x) => x.id)).toEqual(['a', 'd', 'e']);
  });

  it('offers everything else for an unconnected goal', () => {
    expect(candidateDependencies(goals, 'd').map((x) => x.id)).toEqual(['a', 'b', 'c', 'e']);
  });
});

describe('findDependencyCycle', () => {
  it('is null for a clean graph, including shared dependencies', () => {
    expect(findDependencyCycle([g('a'), g('b', 'a'), g('c', 'a', 'b')])).toBeNull();
    expect(findDependencyCycle([])).toBeNull();
  });

  it('finds self-dependencies and longer loops', () => {
    expect(findDependencyCycle([g('a', 'a')])).toBe('a');
    expect(findDependencyCycle([g('a', 'b'), g('b', 'c'), g('c', 'a')])).not.toBeNull();
  });

  it('ignores references to goals that do not exist', () => {
    expect(findDependencyCycle([g('a', 'ghost')])).toBeNull();
  });
});

describe('dependencyOptions', () => {
  const nodes = [
    { id: 'a', title: 'A', icon: '🎯', status: 'completed' as const },
    { id: 'b', title: 'B', status: 'not-started' as const, dependsOn: ['a'], hint: 'Work' },
    { id: 'c', title: 'C', status: 'in-progress' as const, dependsOn: ['b'] },
  ];

  it('leaves out the node itself and anything already waiting on it', () => {
    expect(dependencyOptions(nodes, 'a').map((o) => o.id)).toEqual([]);
    expect(dependencyOptions(nodes, 'b').map((o) => o.id)).toEqual(['a']);
    expect(dependencyOptions(nodes, 'c').map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('offers everything while creating, and carries title, icon, status and hint', () => {
    const all = dependencyOptions(nodes, undefined);
    expect(all.map((o) => o.id)).toEqual(['a', 'b', 'c']);
    expect(all[0]).toEqual({ id: 'a', title: 'A', icon: '🎯', status: 'completed', hint: undefined });
    expect(all[1].hint).toBe('Work');
  });
});

describe('orderByDependencies', () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it('leaves an order that already respects the dependencies alone', () => {
    expect(ids(orderByDependencies([g('a'), g('b', 'a'), g('c', 'b')]))).toEqual(['a', 'b', 'c']);
    expect(ids(orderByDependencies([g('x'), g('y'), g('z')]))).toEqual(['x', 'y', 'z']);
  });

  it('moves a goal after everything it depends on — the Salary Review case', () => {
    // Salary Review was placed before the two goals it depends on
    const out = orderByDependencies([g('junior'), g('salary', 'middle', 'azure'), g('middle', 'junior'), g('azure', 'junior')]);
    expect(ids(out)).toEqual(['junior', 'middle', 'azure', 'salary']);
  });

  it('keeps the original order for everything that is not forced to move', () => {
    const out = orderByDependencies([g('a', 'c'), g('b'), g('c'), g('d')]);
    expect(ids(out)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('handles chains listed in reverse', () => {
    expect(ids(orderByDependencies([g('c', 'b'), g('b', 'a'), g('a')]))).toEqual(['a', 'b', 'c']);
  });

  it('ignores dependencies on things outside the list, and self-references', () => {
    expect(ids(orderByDependencies([g('a', 'elsewhere'), g('b', 'b')]))).toEqual(['a', 'b']);
  });

  it('survives a loop, keeping every item exactly once', () => {
    const out = orderByDependencies([g('a', 'b'), g('b', 'a'), g('c')]);
    expect(ids(out).sort()).toEqual(['a', 'b', 'c']);
  });

  it('does not mutate its input', () => {
    const input = [g('b', 'a'), g('a')];
    orderByDependencies(input);
    expect(ids(input)).toEqual(['b', 'a']);
  });
});

describe('connectedIds', () => {
  const items = [{ id: 'a' }, { id: 'b', dependsOn: ['a'] }, { id: 'c', dependsOn: ['b'] }, { id: 'd' }, { id: 'e', dependsOn: ['a', 'gone'] }];
  it('follows the chain both ways, without wandering onto side branches', () => {
    expect([...connectedIds(items, 'b')].sort()).toEqual(['a', 'b', 'c']);
    expect([...connectedIds(items, 'd')]).toEqual(['d']);
  });
  it('survives a loop', () => {
    expect(connectedIds([{ id: 'x', dependsOn: ['y'] }, { id: 'y', dependsOn: ['x'] }], 'x').size).toBe(2);
  });
});

describe('nextUp', () => {
  const s = (id: string, status: 'not-started' | 'in-progress' | 'completed', waitingOn: unknown[] = []) => ({ id, status, waitingOn });
  it('is a started step before the rest, never a finished or waiting one', () => {
    expect(nextUp([s('a', 'completed'), s('b', 'not-started', ['x']), s('c', 'not-started'), s('d', 'in-progress')])?.id).toBe('d');
    expect(nextUp([s('b', 'in-progress', ['x']), s('c', 'not-started')])?.id).toBe('c');
    expect(nextUp([s('a', 'completed')])).toBeUndefined();
  });
});
