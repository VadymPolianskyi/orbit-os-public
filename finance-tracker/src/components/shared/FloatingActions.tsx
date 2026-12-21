import { useCallback, useSyncExternalStore, type ReactNode } from 'react';

export interface FloatingAction {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  /** The main action — rendered filled, at the bottom of the stack (closest to the thumb). */
  primary?: boolean;
}

interface Props {
  actions: FloatingAction[];
  /**
   * Only appear once the page is scrolled this far. Near the top the page's own
   * header buttons are still on screen, and two copies of the same control
   * competing for attention is worse than one.
   */
  showAfter?: number;
}

/**
 * Page-level "add" actions, pinned to the bottom-right corner so they stay
 * reachable half-way down a long list instead of forcing a scroll back to the
 * header. The alternative already used by Dashboard/Spending is a `sticky top-0`
 * header (see CLAUDE.md § UX conventions); this suits pages whose header also
 * carries a year picker and filters, where pinning the whole bar would eat a lot
 * of vertical space.
 *
 * Sits at `z-40`, below `Modal`'s `z-50`, so it never floats over an open dialog.
 */
export function FloatingActions({ actions, showAfter = 240 }: Props) {
  // Subscribed rather than held in state, because state gets stale: routing to
  // another page doesn't fire a scroll event, so a cached flag stayed visible
  // on a short page (and stayed hidden on a long one) until the next scroll.
  // Reading the live value at render time can't drift, and snapshotting the
  // boolean — not the pixel offset — means a scroll only re-renders when the
  // answer actually changes.
  const subscribe = useCallback((onChange: () => void) => {
    window.addEventListener('scroll', onChange, { passive: true });
    window.addEventListener('resize', onChange);
    return () => {
      window.removeEventListener('scroll', onChange);
      window.removeEventListener('resize', onChange);
    };
  }, []);
  const visible = useSyncExternalStore(
    subscribe,
    () => window.scrollY > showAfter,
    () => false
  );

  if (actions.length === 0) return null;

  return (
    <>
      {/* Room under the page's last content, so it can always be scrolled clear
          of the buttons. They're rendered at the end of every page, so this
          spacer lands exactly there. Without it the Poupança grid's Total row
          sat permanently under them at the bottom of the page. */}
      <div aria-hidden className="h-20" />
      {/* Compact on purpose: round icon buttons in one row, the label sliding out
          only on hover/focus. The old full-width labelled pills, stacked, covered
          a ~200×100px block of whatever was underneath. */}
      <div
        className={`fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex flex-row-reverse items-center gap-2 transition-all duration-200 ${
          visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
        aria-hidden={!visible}
      >
        {/* flex-row-reverse: the primary action sits in the corner, closest to the thumb. */}
        {[...actions].sort((a, b) => Number(!!b.primary) - Number(!!a.primary)).map((action) => (
          <button
            key={action.label}
            onClick={action.onClick}
            tabIndex={visible ? 0 : -1}
            title={action.label}
            aria-label={action.label}
            className={`group/fab flex items-center h-11 min-w-11 px-3.5 rounded-full text-sm font-medium shadow-lg transition-colors ${
              action.primary
                ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-blue-600/25'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800'
            }`}
          >
            <span className="shrink-0">{action.icon}</span>
            <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-200 group-hover/fab:max-w-40 group-hover/fab:ml-2 group-hover/fab:opacity-100 group-focus-visible/fab:max-w-40 group-focus-visible/fab:ml-2 group-focus-visible/fab:opacity-100">
              {action.label}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
