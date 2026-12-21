import { describe, expect, it } from 'vitest';
import { isTrustedOrigin, targetOriginFor } from './origin';

describe('isTrustedOrigin', () => {
  // Defaults from config.ts (no VITE_* overrides in tests)
  it.each([
    'http://localhost:5179', // goals
    'http://localhost:5174', // finance
    'http://localhost:5177', // investment
    'http://localhost:5175', // events
    'http://localhost:5178', // fitness
    'http://localhost:5180', // saude
  ])('accepts embedded app origin %s', (o) => {
    expect(isTrustedOrigin(o)).toBe(true);
  });

  it.each([
    'http://localhost:5176', // the hub itself isn't an embedded app
    'http://localhost:8745', // event-scout API, never posts
    'http://localhost:8748', // saude API, never posts
    'http://localhost:9999',
    'http://localhost',
    'http://127.0.0.1:5174', // alias of a trusted origin, but not what the iframe loads
    'https://localhost:5174', // wrong scheme
    'http://evil.com',
    'http://localhost.evil.com',
    'http://localhost:5174/path',
    'null',
    '',
  ])('rejects %s', (o) => {
    expect(isTrustedOrigin(o)).toBe(false);
  });
});

describe('targetOriginFor', () => {
  it('strips path, query and hash down to the origin', () => {
    expect(targetOriginFor('http://localhost:5174/budget?x=1#y')).toBe('http://localhost:5174');
    expect(targetOriginFor('http://localhost:5177')).toBe('http://localhost:5177');
  });

  it('returns the opaque origin for unparsable input', () => {
    expect(targetOriginFor('not a url')).toBe('null');
    expect(targetOriginFor('')).toBe('null');
  });
});
