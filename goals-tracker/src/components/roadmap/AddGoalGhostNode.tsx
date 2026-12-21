import { Plus } from 'lucide-react';
import { t } from '../../i18n';

interface Props {
  x: number;
  y: number;
  onClick: () => void;
}

export function AddGoalGhostNode({ x, y, onClick }: Props) {
  return (
    <button
      onClick={onClick}
      className="absolute flex flex-col items-center rounded-full"
      style={{ left: x, top: y, transform: 'translate(-50%, -50%)', transitionProperty: 'top', transitionDuration: '300ms', transitionTimingFunction: 'ease-in-out' }}
    >
      <div className="w-14 h-14 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-450 flex items-center justify-center hover:border-violet-400 hover:text-violet-500 dark:hover:border-violet-500 dark:hover:text-violet-400 transition-colors">
        <Plus size={20} />
      </div>
      <span className="absolute top-full mt-2 w-28 text-center text-xs text-slate-500 dark:text-slate-450">
        {t('roadmap.addGoalShort')}
      </span>
    </button>
  );
}
