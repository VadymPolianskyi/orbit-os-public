import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useSupplementStore } from '../../store/supplementStore';
import { SupplementForm } from './SupplementForm';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import type { SupplementEntry } from '../../types';
import { t } from '../../i18n';

interface Props {
  entry: SupplementEntry;
}

export function SupplementRow({ entry }: Props) {
  const { deleteEntry } = useSupplementStore();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 group">
        <div>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{entry.name}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">{entry.amount} {entry.unit}{entry.note ? ` · ${entry.note}` : ''}</p>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => setEditing(true)}
            className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors"
          >
            <Pencil size={13} />
          </button>
          <button
            onClick={() => setConfirming(true)}
            aria-label={t('pages.s.del')}
            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      {editing && <SupplementForm initial={entry} onClose={() => setEditing(false)} />}
      {confirming && (
        <ConfirmDialog
          title={t('pages.s.delQ')}
          message={t('pages.s.delMsg', { name: entry.name, amount: `${entry.amount} ${entry.unit}` })}
          onConfirm={() => { deleteEntry(entry.id); setConfirming(false); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
