import type { TankFill } from '../../selectors/fuelTank';
import { TANK_ADDED, TANK_BEFORE, fmtLiters, pctOf } from './tankFormat';
import { t } from '../../i18n';

/** The tank as a bar, shown in the fill-up form while the litres are typed. */
export function TankPreview({ fill, capacity }: { fill: TankFill; capacity: number }) {
  const { before, after, basis, over } = fill;
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
      {before !== null && after !== null && (
        <>
          <div className="mb-1.5 flex justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <span>
              {t('garage.tank.before')}: <strong className="tabular-nums">{basis === 'measured' ? '' : '≈ '}{fmtLiters(before)} · {pctOf(before, capacity)}</strong>
            </span>
            <span className="text-right">
              {t('garage.tank.after')}: <strong className="tabular-nums">{pctOf(after, capacity)}</strong>
            </span>
          </div>
          <div className="flex h-4 gap-0.5 overflow-hidden rounded-md bg-slate-200 dark:bg-slate-700">
            <div className="transition-all duration-500" style={{ width: `${(before / capacity) * 100}%`, backgroundColor: TANK_BEFORE }} />
            <div className="transition-all duration-500" style={{ width: `${((after - before) / capacity) * 100}%`, backgroundColor: TANK_ADDED }} />
          </div>
        </>
      )}
      <p className={`text-[11px] ${before !== null ? 'mt-1.5' : ''} ${over > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {over > 0 ? `⚠ ${t('garage.tank.over', { liters: over.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) })}` : t(`garage.tank.basis.${basis}`)}
      </p>
    </div>
  );
}
