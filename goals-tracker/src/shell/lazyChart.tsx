// Charts that load when they are about to be seen.
// SHARED FILE: identical in every app that has src/shell/. Edit one and copy it to the others.
import { Suspense, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import { lazyPage } from './lazyPage';

/** Start loading this far (px) before a chart scrolls into view. */
const HEAD_START = 300;

function isNear(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.top < window.innerHeight + HEAD_START && box.bottom > -HEAD_START; // hidden: no width
}

/**
 * The chart library is bigger than everything else on a page together, so a page shows its
 * numbers first and each chart joins when it comes near the screen. One in a section phones
 * hide (`hidden md:block`) never loads there. `height` holds its place, in px.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any props: the chart's own type is kept
export function lazyChart<K extends string, C extends ComponentType<any>>(load: () => Promise<{ [P in K]: C }>, name: K, height = 240) {
  const Chart = lazyPage(load, name) as ComponentType<ComponentProps<C>>;
  return function LazyChart(props: ComponentProps<C>) {
    const spot = useRef<HTMLDivElement>(null);
    const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
    useLayoutEffect(() => {
      const el = spot.current;
      if (near || !el) return;
      if (isNear(el)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- already on screen: known only once laid out
        setNear(true);
        return;
      }
      // root: document, or the head start is ignored inside the hub's iframe.
      const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
        root: document,
        rootMargin: `${HEAD_START}px`,
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, [near]);
    if (!near) return <div ref={spot} style={{ minHeight: height }} />;
    return (
      <Suspense fallback={<div style={{ minHeight: height }} />}>
        <Chart {...props} />
      </Suspense>
    );
  };
}

/** A modal that needs the chart library: loads when opened. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any props: the modal's own type is kept
export function lazyModal<K extends string, C extends ComponentType<any>>(load: () => Promise<{ [P in K]: C }>, name: K) {
  const Modal = lazyPage(load, name) as ComponentType<ComponentProps<C>>;
  return function LazyModal(props: ComponentProps<C>) {
    return (
      <Suspense fallback={null}>
        <Modal {...props} />
      </Suspense>
    );
  };
}
