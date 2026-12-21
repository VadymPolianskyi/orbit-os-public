import { AlertCircle, Clock } from 'lucide-react';
import { dueDateUrgency, dueDateLabel } from '../../utils/dueDateStatus';

interface Props {
  dueDate?: string;
  className?: string;
}

// Small pill, same shape as the tag pills / LinkedHabitBadge elsewhere in this
// app — renders nothing for 'on-track'/'none' so it only ever draws attention
// to a date that actually needs it. Purely visual: never touches the stored
// `status` field on the Task/Goal it's shown next to.
export function DueDateBadge({ dueDate, className = '' }: Props) {
  const urgency = dueDateUrgency(dueDate);
  if (urgency === 'on-track' || urgency === 'none') return null;

  const isOverdue = urgency === 'overdue';
  const Icon = isOverdue ? AlertCircle : Clock;
  const colorClasses = isOverdue
    ? 'bg-rose-50 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400'
    : 'bg-amber-50 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400';

  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0 ${colorClasses} ${className}`}
    >
      <Icon size={10} />
      {dueDateLabel(dueDate!)}
    </span>
  );
}
