import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Opens a page's form when its URL carries `?add=1` — how the Orbit hub's quick actions land
 * straight on "add" — then drops the flag, so a reload or Back doesn't open it again.
 * Works when the page is already mounted, too (the hub navigates a live iframe).
 */
export function useOpenFromQuery(open: () => void, param = 'add'): void {
  const [params, setParams] = useSearchParams();
  const wanted = params.get(param) === '1';
  useEffect(() => {
    if (!wanted) return;
    open();
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(param);
        return next;
      },
      { replace: true }
    );
  }, [wanted, open, param, setParams]);
}
