// SHARED FILE: identical in every app that has src/shell/.
import { Suspense, type ReactNode } from 'react';

/** The page area while the page's code downloads; the menu around it is already usable. */
export function PageSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="animate-pulse space-y-4">
          <div className="h-8 w-40 rounded-lg bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-56 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
