import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

/** Small (i) with a hover explanation — keeps a paragraph of method out of the layout. */
export function InfoTip({ children, align = 'left' }: { children: ReactNode; align?: 'left' | 'right' }) {
  return (
    <span className="relative group inline-flex">
      <Info size={12} className="text-slate-400 dark:text-slate-500 cursor-help" />
      {/* Not rendered below md: a phone has no hover to show it, and the invisible 288px box still
          widened the page, so Plan, Stocks, Metals and UA Bonds scrolled sideways. */}
      <span
        className={`max-md:hidden pointer-events-none absolute ${align === 'right' ? 'right-0' : 'left-0'} top-5 z-20 w-72 rounded-lg bg-slate-800 text-slate-100 text-[11px] font-normal leading-snug p-2.5 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity text-left`}
      >
        {children}
      </span>
    </span>
  );
}
