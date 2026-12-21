import { useState } from 'react';
import { X } from 'lucide-react';
import { t } from '../../i18n';

interface Props {
  value: string[];
  onChange: (tags: string[]) => void;
}

export function TagInput({ value, onChange }: Props) {
  const [draft, setDraft] = useState('');

  function commit() {
    const t = draft.trim().replace(/,$/, '');
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft('');
  }

  function remove(tag: string) {
    onChange(value.filter((t) => t !== tag));
  }

  return (
    <div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {value.map((t) => (
            <span
              key={t}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400"
            >
              {t}
              <button type="button" onClick={() => remove(t)} className="hover:text-violet-900 dark:hover:text-violet-200">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Backspace' && !draft && value.length > 0) {
            remove(value[value.length - 1]);
          }
        }}
        onBlur={commit}
        placeholder={t('roadmap.tagPh')}
        className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
      />
    </div>
  );
}
