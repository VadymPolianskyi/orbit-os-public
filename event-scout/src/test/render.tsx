import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// Minimal render helper (no Testing Library dependency): mounts into a fresh
// container and flushes effects/promises through act().
export interface Rendered {
  container: HTMLElement;
  unmount: () => void;
}

const mounted: Root[] = [];

export async function render(ui: ReactElement): Promise<Rendered> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push(root);
  await act(async () => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => act(() => root.unmount()),
  };
}

export function cleanup() {
  while (mounted.length) {
    const root = mounted.pop()!;
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
}

/** Lets pending promises (mocked fetches) settle and re-render. */
export async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

export async function click(el: Element | null) {
  if (!el) throw new Error('click target not found');
  await act(async () => {
    (el as HTMLElement).click();
  });
  await flush();
}

/** Sets an input's value the way React's onChange expects. */
export async function typeInto(el: Element | null, value: string) {
  if (!el) throw new Error('input not found');
  const input = el as HTMLInputElement;
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export function byText(container: ParentNode, selector: string, text: string | RegExp): HTMLElement | null {
  return (
    Array.from(container.querySelectorAll<HTMLElement>(selector)).find((el) =>
      typeof text === 'string' ? el.textContent?.includes(text) : text.test(el.textContent ?? '')
    ) ?? null
  );
}
