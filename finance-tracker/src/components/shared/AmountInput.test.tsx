// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AmountInput } from './AmountInput';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;

function type(input: HTMLInputElement, text: string) {
  // React tracks the value via the native setter; assigning .value directly
  // would be swallowed as "no change".
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

afterEach(() => container?.remove());

describe('AmountInput', () => {
  it('commits the typed amount without waiting for blur (Enter-to-submit)', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const onChange = vi.fn();
    const root = createRoot(container);
    act(() => root.render(<AmountInput value={0} onChange={onChange} />));
    const input = container.querySelector('input')!;

    act(() => {
      input.focus();
      type(input, '15,50');
    });

    // No blur event has fired — the value must already be with the parent.
    expect(onChange).toHaveBeenLastCalledWith(1550);
    act(() => root.unmount());
  });
});
