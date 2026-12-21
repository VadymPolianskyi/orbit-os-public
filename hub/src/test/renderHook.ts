import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// Minimal renderHook for jsdom tests — avoids pulling in @testing-library
// for the handful of hook tests the hub has.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export function renderHook<P, R>(hook: (props: P) => R, initialProps: P) {
  const result: { current: R } = { current: undefined as R };
  const container = document.createElement('div');
  let root: Root;
  function Probe({ p }: { p: P }) {
    result.current = hook(p);
    return null;
  }
  act(() => {
    root = createRoot(container);
    root.render(createElement(Probe, { p: initialProps }));
  });
  return {
    result,
    rerender(props: P) {
      act(() => root.render(createElement(Probe, { p: props })));
    },
    unmount() {
      act(() => root.unmount());
    },
  };
}
