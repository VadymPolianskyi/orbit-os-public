// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { hubOpenPath } from './orbitHub';

const msg = (data: unknown, origin = 'http://localhost:5176') => new MessageEvent('message', { origin, data });

describe('hubOpenPath — the hub quick actions open a page in this app', () => {
  it('returns the path the hub asks for', () => {
    expect(hubOpenPath(msg({ source: 'orbit-hub', type: 'orbit:open', path: '/x?add=1' }))).toBe('/x?add=1');
  });

  it('ignores the message from any origin but the hub', () => {
    expect(hubOpenPath(msg({ source: 'orbit-hub', type: 'orbit:open', path: '/x' }, 'http://evil.example'))).toBeNull();
  });

  it('ignores other sources and types', () => {
    expect(hubOpenPath(msg({ source: 'orbit-finance', type: 'orbit:open', path: '/x' }))).toBeNull();
    expect(hubOpenPath(msg({ source: 'orbit-hub', type: 'orbit:theme', path: '/x' }))).toBeNull();
    expect(hubOpenPath(msg(null))).toBeNull();
  });

  it.each(['https://evil.example/', '//evil.example/x', 'x', '/\\evil.example', 42])('refuses %j', (path) => {
    expect(hubOpenPath(msg({ source: 'orbit-hub', type: 'orbit:open', path }))).toBeNull();
  });
});
