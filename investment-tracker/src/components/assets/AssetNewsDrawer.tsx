import { useEffect } from 'react';
import { Newspaper, X } from 'lucide-react';
import type { AssetClass } from '../../types';
import { AssetNewsCard } from './AssetNewsCard';
import { t } from '../../i18n';

interface Props {
  symbol: string;
  assetClass: AssetClass;
  onClose: () => void;
}

/**
 * News opens on demand in a side panel instead of taking a card on the page:
 * most visits are to check the position, not to read headlines. The card only
 * mounts while the panel is open, so news isn't even fetched until asked for.
 */
export function AssetNewsDrawer({ symbol, assetClass, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside
        role="dialog"
        aria-label={t('assets.news.title', { symbol })}
        className="relative h-full w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-2xl flex flex-col animate-[slideIn_.18s_ease-out]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Newspaper size={16} /> {t('assets.news.title', { symbol })}
          </h2>
          <button
            onClick={onClose}
            title={t('assets.news.closeEsc')}
            className="p-1 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <AssetNewsCard symbol={symbol} assetClass={assetClass} embedded />
        </div>
      </aside>
      {/* i18n-ignore */}
      <style>{'@keyframes slideIn{from{transform:translateX(24px);opacity:.4}to{transform:none;opacity:1}}'}</style>
    </div>
  );
}
