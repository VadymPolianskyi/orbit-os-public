// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { InfoTip } from './InfoTip';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('InfoTip', () => {
  // The hidden tooltip (opacity 0, w-72) still counted toward the page's width, so on a 375px
  // phone Plan/Stocks/Metals/UA Bonds scrolled sideways. jsdom has no layout: pin the class.
  it('takes the hover tooltip out of the layout below md', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<InfoTip>How this is computed</InfoTip>));
    const tip = [...container.querySelectorAll('span')].filter((s) => s.textContent === 'How this is computed').at(-1)!;
    expect(tip.className.split(' ')).toContain('max-md:hidden');
    await act(async () => root.unmount());
  });
});
