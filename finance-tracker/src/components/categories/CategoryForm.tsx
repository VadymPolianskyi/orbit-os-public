import { useState } from 'react';
import { Modal } from '../shared/Modal';
import type { Category } from '../../types';
import { t } from '../../i18n';

const PRESET_COLORS = [
  '#3b82f6', '#10b981', '#ef4444', '#f59e0b', '#8b5cf6',
  '#06b6d4', '#ec4899', '#f97316', '#84cc16', '#6b7280',
  '#eab308', '#0ea5e9', '#a855f7', '#f43f5e', '#d946ef',
  '#78716c', '#0891b2', '#14b8a6', '#e11d48',
];

const PRESET_ICONS = [
  // Home & living
  '🏠', '🏡', '🏢', '🔑', '🛋️', '🔌', '💧', '⚡', '🌡️',
  // Finance & money
  '💳', '💰', '💵', '🏦', '📈', '🧾', '💸', '🪙',
  // Transport
  '🚗', '🚕', '🏎️', '✈️', '🚂', '⛽', '🅿️', '🛵',
  // Food & shopping
  '🛒', '🍽️', '🥗', '🍕', '🍔', '☕', '🛍️', '🧴', '👕',
  // Health
  '💊', '🏥', '🩺', '🦷', '💉', '🧠', '🏃', '💇',
  // Education & work
  '📚', '🎓', '💻', '📝', '🔬', '📐', '🖥️',
  // Entertainment & leisure
  '🎭', '🎬', '🎮', '🎵', '🎨', '📺', '🎯', '⚽', '🎾', '🏋️',
  // Pets
  '🐶', '🐱', '🐕', '🐈', '🐾', '🦴', '🐠',
  // Tech & subscriptions
  '📱', '🔧', '⚙️', '🖨️', '📡', '🔋',
  // Travel & leisure
  '🏖️', '🏕️', '🗺️', '🧳', '🎡',
  // Misc
  '📦', '🎁', '💡', '🔐', '🌱', '♻️', '⭐', '🌍', '🛡️', '❤️',
];

interface Props {
  category?: Category;
  onSave: (data: Omit<Category, 'id'>) => void;
  onClose: () => void;
}

export function CategoryForm({ category, onSave, onClose }: Props) {
  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState(category?.color ?? PRESET_COLORS[0]);
  const [icon, setIcon] = useState(category?.icon ?? '📦');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), color, icon });
    onClose();
  }

  return (
    <Modal title={category ? t('bcat.edit') : t('bcat.new')} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('bcat.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('bcat.icon')}</label>
          <div className="max-h-44 overflow-y-auto scrollbar-thin rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2">
            <div className="flex flex-wrap gap-1.5">
              {PRESET_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center transition-colors flex-shrink-0 ${icon === ic ? 'bg-blue-100 dark:bg-blue-400/10 ring-2 ring-blue-400' : 'bg-white dark:bg-slate-900 hover:bg-slate-100 hover:dark:bg-slate-800'}`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('bcat.color')}</label>
          <div className="flex flex-wrap gap-2">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'hover:scale-105'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
          <span className="text-2xl">{icon}</span>
          <span className="font-medium text-sm" style={{ color }}>{name || t('bcat.preview')}</span>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {category ? t('common.save') : t('bcat.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
