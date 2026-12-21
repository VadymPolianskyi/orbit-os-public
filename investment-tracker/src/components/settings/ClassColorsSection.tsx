import { Palette } from 'lucide-react';
import { useClassColorStore, useClassColors } from '../../store/classColorStore';
import { ALL_CLASSES, CLASS_COLORS } from '../../utils/classColors';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

/** Pick the colour each asset class is drawn in, on every chart and badge. */
export function ClassColorsSection() {
  const colors = useClassColors();
  const overrides = useClassColorStore((s) => s.overrides);
  const setColor = useClassColorStore((s) => s.setColor);
  const resetColor = useClassColorStore((s) => s.resetColor);
  const resetAll = useClassColorStore((s) => s.resetAll);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 mb-5">
      <div className="flex items-start gap-3 mb-3">
        <Palette size={18} className="text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('colors.title')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('colors.desc')}
          </p>
        </div>
        {Object.keys(overrides).length > 0 && (
          <button onClick={resetAll} className="text-xs text-slate-500 dark:text-slate-400 hover:underline shrink-0">
            {t('colors.resetAll')}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {ALL_CLASSES.map((cls) => (
          <label key={cls} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input
              type="color"
              value={colors[cls]}
              onChange={(e) => setColor(cls, e.target.value)}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
            />
            <span className="flex-1">{assetClassLabel(cls)}</span>
            {overrides[cls] && (
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); resetColor(cls); }}
                className="text-[11px] text-slate-400 hover:underline"
                title={t('colors.backTo', { color: CLASS_COLORS[cls] })}
              >
                {t('colors.reset')}
              </button>
            )}
          </label>
        ))}
      </div>
    </div>
  );
}
