// SHARED TEST: same copy in every app that has src/shell/.
// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const realParent = Object.getOwnPropertyDescriptor(window, 'parent');
let root: Root | null = null;
let host: HTMLDivElement;

function setFrame(embedded: boolean, width: number) {
  Object.defineProperty(window, 'parent', { configurable: true, value: embedded ? {} : window });
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
}

/** The modules read the frame's size when they load, so each case loads them afresh. */
async function renderApp(load: () => Promise<{ Home: () => React.JSX.Element }>) {
  vi.resetModules();
  const { AppRoutes } = await import('./AppRoutes');
  const { lazyPage } = await import('./lazyPage');
  const { PageSuspense } = await import('./PageSuspense');
  const Home = lazyPage(load, 'Home');
  await act(async () => {
    root = createRoot(host);
    root.render(
      <MemoryRouter>
        <PageSuspense>
          <AppRoutes parked={<i>pricer</i>}>
            <Route index element={<Home />} />
          </AppRoutes>
        </PageSuspense>
      </MemoryRouter>
    );
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  host = document.createElement('div');
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  if (realParent) Object.defineProperty(window, 'parent', realParent);
});

describe('an app parked in the hub', () => {
  it('renders no page until it is shown, then keeps its pages', async () => {
    setFrame(true, 1);
    const load = vi.fn(async () => ({ Home: () => <b>home page</b> }));
    await renderApp(load);
    expect(host.textContent).toBe('pricer');
    expect(load).not.toHaveBeenCalled();

    await act(async () => {
      window.innerWidth = 390;
      window.dispatchEvent(new Event('resize'));
    });
    expect(host.textContent).toBe('home page');

    await act(async () => {
      window.innerWidth = 1;
      window.dispatchEvent(new Event('resize'));
    });
    expect(host.textContent).toBe('home page');
  });

  it('downloads the page it will open on once things are quiet', async () => {
    setFrame(true, 1);
    const load = vi.fn(async () => ({ Home: () => <b>home page</b> }));
    await renderApp(load);
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect(load).toHaveBeenCalled();
    expect(host.textContent).toBe('pricer');
  });

  it.each([
    ['standalone, however narrow', false, 1],
    ['open in the hub', true, 390],
  ])('is not parked when %s', async (_name, embedded, width) => {
    setFrame(embedded, width);
    await renderApp(async () => ({ Home: () => <b>home page</b> }));
    expect(host.textContent).toBe('home page');
  });
});

describe('a page whose code does not download', () => {
  it('says so instead of leaving a blank app when a reload would not help', async () => {
    setFrame(false, 390);
    sessionStorage.setItem('orbit:page-reload', String(Date.now())); // already reloaded just now
    await renderApp(async () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    });
    expect(host.querySelector('[role=alert] button')).not.toBeNull();
  });

  it('reloads at most once a minute, and never offline', async () => {
    const { shouldReload } = await import('./lazyPage');
    expect(shouldReload(0, 1_000_000, true)).toBe(true);
    expect(shouldReload(990_000, 1_000_000, true)).toBe(false);
    expect(shouldReload(0, 1_000_000, false)).toBe(false);
  });
});

describe('lazyChart', () => {
  async function renderChart(box: { width: number; top: number }) {
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof seen) {
          seen = cb;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...box, bottom: box.top + 100 } as DOMRect);
    const load = vi.fn(async () => ({ Chart: () => <b>chart</b> }));
    const { lazyChart } = await import('./lazyChart');
    const Chart = lazyChart(load, 'Chart');
    await act(async () => {
      root = createRoot(host);
      root.render(<Chart />);
    });
    return { load, scrollTo: () => act(async () => seen?.([{ isIntersecting: true }])) };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('on screen: loads at once', async () => {
    await renderChart({ width: 300, top: 500 });
    expect(host.textContent).toBe('chart');
  });

  it('far below: waits until it comes near', async () => {
    const { load, scrollTo } = await renderChart({ width: 300, top: 5000 });
    expect(load).not.toHaveBeenCalled();
    await scrollTo();
    expect(host.textContent).toBe('chart');
  });

  it('in a section phones hide: never loads', async () => {
    const { load } = await renderChart({ width: 0, top: 0 });
    expect(load).not.toHaveBeenCalled();
  });
});
