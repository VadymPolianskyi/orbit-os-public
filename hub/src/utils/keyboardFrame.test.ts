import { describe, expect, it } from 'vitest';
import { keyboardFrameStyle } from './keyboardFrame';

describe('keyboardFrameStyle', () => {
  it('fits the frame to the area above an open keyboard', () => {
    expect(keyboardFrameStyle({ height: 420, offsetTop: 0, scale: 1 }, 1000)).toEqual({
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      height: 420,
      zIndex: 20,
    });
  });

  it('follows the visible area when the browser has scrolled it', () => {
    expect(keyboardFrameStyle({ height: 420, offsetTop: 260, scale: 1 }, 1000)?.top).toBe(260);
  });

  it('does nothing with no keyboard, a collapsing URL bar or a pinch zoom', () => {
    expect(keyboardFrameStyle(null, 1000)).toBeNull();
    expect(keyboardFrameStyle({ height: 1000, offsetTop: 0, scale: 1 }, 1000)).toBeNull();
    expect(keyboardFrameStyle({ height: 940, offsetTop: 0, scale: 1 }, 1000)).toBeNull();
    expect(keyboardFrameStyle({ height: 500, offsetTop: 100, scale: 2 }, 1000)).toBeNull();
  });
});
