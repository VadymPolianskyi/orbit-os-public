import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useGoalStore } from '../../store/goalStore';
import type { GoalPath } from '../../types';
import { t } from '../../i18n';

const ICONS = ['🏠', '💼', '🏃', '💪', '🎓', '💰', '✈️', '🎨', '🧘', '🌱', '📚', '❤️', '🎮', '🚀'];

interface Props {
  path?: GoalPath; // edit when given, create otherwise
  onClose: () => void;
  onSaved?: (id: string) => void; // after create or save
  onDeleted?: () => void;
}

/** Create, rename or delete a roadmap path ("Work", "Sport", "Lifestyle"…). */
export function PathFormModal({ path, onClose, onSaved, onDeleted }: Props) {
  const addPath = useGoalStore((s) => s.addPath);
  const updatePath = useGoalStore((s) => s.updatePath);
  const deletePath = useGoalStore((s) => s.deletePath);
  const goals = useGoalStore((s) => s.goals);
  const [name, setName] = useState(path?.name ?? '');
  const [icon, setIcon] = useState<string | undefined>(path?.icon);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const goalCount = path ? goals.filter((g) => g.pathId === path.id).length : 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (path) {
      updatePath(path.id, { name: trimmed, icon });
      onSaved?.(path.id);
    } else {
      onSaved?.(addPath({ name: trimmed, icon }));
    }
    onClose();
  }

  return (
    <Modal title={path ? t('roadmap.pf.edit') : t('roadmap.path.newShort')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('roadmap.pf.name')}</label>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('roadmap.pf.namePh')}
            className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('roadmap.pf.icon')}</label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setIcon(undefined)}
              title={t('roadmap.pf.noIcon')}
              className={`w-8 h-8 rounded-lg text-xs text-slate-400 ${icon === undefined ? 'bg-violet-100 dark:bg-violet-400/20 ring-2 ring-violet-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              —
            </button>
            {ICONS.map((e) => (
              <button
                type="button"
                key={e}
                onClick={() => setIcon(e)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-base ${icon === e ? 'bg-violet-100 dark:bg-violet-400/20 ring-2 ring-violet-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 pt-1">
          {path && (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              title={t('roadmap.pf.delete')}
              className="px-3 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 hover:border-rose-300 rounded-xl transition-colors"
            >
              <Trash2 size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="flex-1 bg-violet-500 hover:bg-violet-600 text-white rounded-xl py-2.5 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {path ? t('common.save') : t('roadmap.pf.create')}
          </button>
        </div>
      </form>
      {confirmingDelete && path && (
        <ConfirmDialog
          message={
            <>
              {t('roadmap.pf.confirm')} <span className="font-semibold">"{path.name}"</span>?
              {goalCount > 0 ? t('roadmap.pf.goalsMove', { count: goalCount }) : ''}
            </>
          }
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => {
            deletePath(path.id);
            onDeleted?.();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
