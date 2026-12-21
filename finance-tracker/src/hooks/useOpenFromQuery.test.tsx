// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { act, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { useOpenFromQuery } from './useOpenFromQuery';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const seen: { open: boolean; search: string; navigate: NavigateFunction | null } = { open: false, search: '', navigate: null };

function Page() {
  const [open, setOpen] = useState(false);
  useOpenFromQuery(() => setOpen(true));
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    seen.open = open;
    seen.search = location.search;
    seen.navigate = navigate;
  });
  return null;
}

function mount(url: string) {
  container = document.createElement('div');
  root = createRoot(container);
  act(() => {
    root!.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/page" element={<Page />} />
        </Routes>
      </MemoryRouter>
    );
  });
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container = null;
});

describe('useOpenFromQuery — the hub quick actions open a form', () => {
  it('opens the form on ?add=1 and removes the flag, keeping other params', () => {
    mount('/page?add=1&tab=x');
    expect(seen.open).toBe(true);
    expect(seen.search).toBe('?tab=x');
  });

  it('does nothing without the flag', () => {
    mount('/page');
    expect(seen.open).toBe(false);
  });

  it('opens it when the page is already mounted and the hub navigates to ?add=1', () => {
    mount('/page');
    act(() => seen.navigate!('/page?add=1'));
    expect(seen.open).toBe(true);
    expect(seen.search).toBe('');
  });
});
