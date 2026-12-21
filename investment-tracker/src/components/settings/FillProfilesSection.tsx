import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAssetStore } from '../../store/assetStore';
import { fillAssetProfiles } from '../../utils/fillAssetProfiles';
import { t } from '../../i18n';

export function FillProfilesSection() {
  const [result, setResult] = useState<{ filled: number; missing: string[] } | null>(null);

  function run() {
    const { assets, updateAsset } = useAssetStore.getState();
    setResult(fillAssetProfiles(assets, updateAsset));
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mt-6">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('profiles.title')}</h2>
      <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
        {t('profiles.desc')}
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={run}
          className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800"
        >
          <Sparkles size={14} /> {t('profiles.fill')}
        </button>
        {result && <span className="text-xs text-slate-500 dark:text-slate-400">{t('profiles.updated', { count: result.filled })}</span>}
      </div>
      {result && result.missing.length > 0 && (
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('profiles.missing', { list: result.missing.join(', ') })}</p>
      )}
    </div>
  );
}
