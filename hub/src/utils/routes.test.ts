// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_SOURCES, getLastPath, listenForRouteChanges, setLastPath } from './routes';

function post(data: unknown, origin = 'http://localhost:5174') {
  window.dispatchEvent(new MessageEvent('message', { data, origin }));
}

describe('getLastPath / setLastPath', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to an empty string', () => {
    expect(getLastPath('finance')).toBe('');
  });

  it('round-trips through localStorage under orbit:lastpath:<app>', () => {
    setLastPath('fitness', '/workouts');
    expect(localStorage.getItem('orbit:lastpath:fitness')).toBe('/workouts');
    expect(getLastPath('fitness')).toBe('/workouts');
  });
});

describe('listenForRouteChanges', () => {
  let stop: () => void;
  beforeEach(() => {
    localStorage.clear();
    stop = listenForRouteChanges();
  });
  afterEach(() => stop());

  it.each(Object.entries(APP_SOURCES))('persists the path for %s (%s)', (app, source) => {
    post({ source, type: 'orbit:route', path: '/sub/page' });
    expect(localStorage.getItem(`orbit:lastpath:${app}`)).toBe('/sub/page');
  });

  it('tells an onRoute callback which app reported which path', () => {
    const seen: [string, string][] = [];
    const stopCb = listenForRouteChanges((app, path) => seen.push([app, path]));
    post({ source: 'orbit-finance', type: 'orbit:route', path: '/spending' });
    post({ source: 'orbit-nope', type: 'orbit:route', path: '/x' });
    stopCb();
    expect(seen).toEqual([['finance', '/spending']]);
  });

  it('ignores a trusted-looking localhost origin that is not an embedded app', () => {
    post({ source: 'orbit-goals', type: 'orbit:route', path: '/habits' }, 'http://localhost:9999');
    expect(getLastPath('goals')).toBe('');
  });

  it('ignores messages from an untrusted origin', () => {
    post({ source: 'orbit-finance', type: 'orbit:route', path: '/budget' }, 'http://evil.com');
    expect(getLastPath('finance')).toBe('');
  });

  it('ignores unknown sources and other message types', () => {
    post({ source: 'finance-tracker', type: 'orbit:route', path: '/budget' }); // finance's data source, not its route source
    post({ source: 'orbit-finance', type: 'summary', path: '/budget' });
    post(null);
    expect(localStorage.length).toBe(0);
  });

  it('stops listening after cleanup', () => {
    stop();
    post({ source: 'orbit-finance', type: 'orbit:route', path: '/budget' });
    expect(getLastPath('finance')).toBe('');
  });
});
