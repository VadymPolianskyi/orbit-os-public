import { useState } from 'react';
import { CheckCircle2, Circle, CircleDot, Clock, Trash2 } from 'lucide-react';
import { formatMinutes } from '../../utils/timeStats';
import { DueDateBadge } from './DueDateBadge';
import type { RoadmapTask } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  task: RoadmapTask;
  onToggle: () => void;
  onDelete: () => void;
  onLogTime?: () => void; // shows the clock button
}

const PARTICLES = Array.from({ length: 6 }, (_, i) => {
  const angle = (i / 6) * Math.PI * 2;
  return { tx: Math.round(Math.cos(angle) * 16), ty: Math.round(Math.sin(angle) * 16) };
});

export function TaskCheckbox({ task, onToggle, onDelete, onLogTime }: Props) {
  const [justCompleted, setJustCompleted] = useState(false);
  const Icon = task.status === 'completed' ? CheckCircle2 : task.status === 'in-progress' ? CircleDot : Circle;
  const iconColor =
    task.status === 'completed'
      ? 'text-violet-500 dark:text-violet-400'
      : task.status === 'in-progress'
      ? 'text-amber-500 dark:text-amber-400'
      : 'text-slate-300 dark:text-slate-600';

  function handleToggle() {
    if (task.status !== 'completed') {
      setJustCompleted(true);
      setTimeout(() => setJustCompleted(false), 700);
    }
    onToggle();
  }

  return (
    <div className="flex items-center gap-2 py-1 group">
      <button onClick={handleToggle} className="relative flex-shrink-0">
        <Icon size={16} className={`${iconColor} transition-colors ${justCompleted ? 'scale-125' : 'scale-100'} transition-transform`} />
        {justCompleted &&
          PARTICLES.map((p, i) => (
            <span
              key={i}
              className="absolute top-1/2 left-1/2 w-1 h-1 rounded-full bg-violet-400 animate-[roadmap-confetti_650ms_ease-out_forwards]"
              style={{ '--tx': `${p.tx}px`, '--ty': `${p.ty}px` } as React.CSSProperties}
            />
          ))}
      </button>
      <span
        className={`flex-1 text-sm ${
          task.status === 'completed'
            ? 'line-through text-slate-500 dark:text-slate-450'
            : 'text-slate-700 dark:text-slate-200'
        }`}
      >
        {task.title}
      </span>
      {task.status !== 'completed' && <DueDateBadge dueDate={task.dueDate} />}
      {onLogTime && (
        <button
          onClick={onLogTime}
          title={task.minutes > 0 ? t('roadmap.loggedMore', { time: formatMinutes(task.minutes) }) : t('roadmap.logTime')}
          className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-full transition-colors ${
            task.minutes > 0
              ? 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:text-violet-500'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 text-slate-300 dark:text-slate-600 hover:text-violet-500'
          }`}
        >
          <Clock size={11} />
          {task.minutes > 0 && formatMinutes(task.minutes)}
        </button>
      )}
      <button
        onClick={onDelete}
        title={t('roadmap.deleteTask')}
        className="opacity-0 group-hover:opacity-100 p-1 text-slate-300 dark:text-slate-600 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded transition-colors"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}
