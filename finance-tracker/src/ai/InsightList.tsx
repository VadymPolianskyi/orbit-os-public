// Findings as rows: used for the free, computed insights and for the AI's points alike.
// SHARED FILE: identical in every app that has src/ai/.
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronRight, Info, Lightbulb } from 'lucide-react';
import type { PointKind } from './aiClient';

export interface Insight {
  id: string;
  kind: PointKind;
  title: string;
  text: string;
  /** In-app page where the person can act on it. */
  to?: string;
}

const LOOK: Record<PointKind, { icon: typeof Info; cls: string }> = {
  warning: { icon: AlertTriangle, cls: 'text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-400/10' },
  tip: { icon: Lightbulb, cls: 'text-amber-500 dark:text-amber-400 bg-amber-50 dark:bg-amber-400/10' },
  good: { icon: CheckCircle2, cls: 'text-emerald-500 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-400/10' },
  info: { icon: Info, cls: 'text-blue-500 dark:text-blue-400 bg-blue-50 dark:bg-blue-400/10' },
};

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((it) => {
        const { icon: Icon, cls } = LOOK[it.kind] ?? LOOK.info;
        const body = (
          <>
            <span className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center ${cls}`}>
              <Icon size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">{it.title}</span>
              <span className="block text-sm text-slate-500 dark:text-slate-400 mt-0.5 break-words">{it.text}</span>
            </span>
            {it.to && <ChevronRight size={16} className="shrink-0 mt-1.5 text-slate-300 dark:text-slate-600" />}
          </>
        );
        return (
          <li key={it.id}>
            {it.to ? (
              <Link to={it.to} className="flex gap-3 py-3 -mx-2 px-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">{body}</Link>
            ) : (
              <div className="flex gap-3 py-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
