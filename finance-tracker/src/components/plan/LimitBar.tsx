import type { LimitStatus } from '../../selectors/categoryPlan';
import { STATUS_BAR } from './planUi';

interface Props {
  line: { spent: number; toPay: number; limit?: number; status: LimitStatus };
  className?: string;
}

/** Solid = spent, striped = planned and not paid yet, against the limit. */
export function LimitBar({ line, className = 'h-2' }: Props) {
  const spent = Math.max(0, line.spent);
  const base = Math.max(line.limit ?? 0, spent + line.toPay, 1);
  const color = STATUS_BAR[line.status];
  return (
    <div className={`rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800 ${className}`} aria-hidden>
      <div className={color} style={{ width: `${(spent / base) * 100}%` }} />
      <div className={`${color} bg-stripes`} style={{ width: `${(line.toPay / base) * 100}%` }} />
    </div>
  );
}
