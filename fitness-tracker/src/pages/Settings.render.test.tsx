// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../utils/photoLibrary', () => ({ countPhotos: () => Promise.resolve(0) }));
const { Settings } = await import('./Settings');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Settings', () => {
  // The Apple Health webhook URL is one unbreakable word. On a 375px phone it made the whole page
  // scroll 48px sideways (orbitos.live). jsdom has no layout: pin that it may break anywhere.
  it('lets the webhook URL wrap on a narrow screen', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<Settings />));
    const code = [...container.querySelectorAll('code')].find((c) => c.textContent?.endsWith('/api/workouts/webhook'));
    expect(code).toBeDefined();
    expect(code!.className.split(' ')).toContain('break-all');
    await act(async () => root.unmount());
  });
});
