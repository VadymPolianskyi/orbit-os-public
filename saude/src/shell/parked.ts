// Is this app loaded but not on screen yet?
// SHARED FILE: identical in finance-tracker, investment-tracker, fitness-tracker,
// goals-tracker and saude (src/shell/). Edit one and copy it to the others.
//
// The hub keeps every app mounted so its bridges can feed the home page, and holds an app
// nobody has opened yet in a 1×1 px frame. Until it is opened it only needs its stores and
// bridges, so its pages (and the chart library) are neither loaded nor rendered.
import { useSyncExternalStore } from 'react';

/** A frame this narrow can only be the hub's parking spot. */
export function isParkedFrame(embedded: boolean, width: number): boolean {
  return embedded && width <= 1;
}

const hasWindow = typeof window !== 'undefined';
let parked = hasWindow && isParkedFrame(window.parent !== window, window.innerWidth);
const listeners = new Set<() => void>();

if (hasWindow && parked) {
  const onResize = () => {
    if (window.innerWidth <= 1) return;
    window.removeEventListener('resize', onResize);
    parked = false;
    listeners.forEach((l) => l());
  };
  window.addEventListener('resize', onResize);
}

/** True until the app is first shown; never true again after that, so pages keep their state. */
export function isParked(): boolean {
  return parked;
}

/** Runs `listener` once, when a parked app is first shown. */
export function onUnpark(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useParked(): boolean {
  return useSyncExternalStore(onUnpark, isParked, () => false);
}
