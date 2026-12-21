import { useBodyStore } from '../../store/bodyStore';
import { calcBMI } from '../../utils/healthMetrics';
import { deriveBody, SKINFOLD_SITES } from '../../utils/anthropometry';
import { formatDate } from '../../utils/dates';
import type { BodyEntry } from '../../types';
import { t } from '../../i18n';

interface Row {
  label: string;
  unit: string;
  value: (e: BodyEntry, heightCm: number) => number | undefined;
  /** Which direction counts as an improvement; undefined = neutral. */
  better?: 'down' | 'up';
}

const GROUPS: { title?: string; rows: Row[] }[] = [
  {
    rows: [
      { get label() { return t('body.weight'); }, unit: 'kg', value: (e) => e.weight },
      { get label() { return t('body.bmi'); }, unit: '', value: (e, h) => (e.weight != null && h > 0 ? Number(calcBMI(e.weight, h).toFixed(2)) : undefined) },
      { get label() { return t('body.fatMass'); }, unit: 'kg', value: (e) => deriveBody(e).fatMass, better: 'down' },
      { get label() { return t('body.bodyFat'); }, unit: '%', value: (e) => e.bodyFat, better: 'down' },
      { get label() { return t('body.leanMass'); }, unit: 'kg', value: (e) => deriveBody(e).leanMass, better: 'up' },
      { get label() { return t('body.leanMass'); }, unit: '%', value: (e) => deriveBody(e).leanPct, better: 'up' },
      { get label() { return t('body.whr'); }, unit: '', value: (e) => deriveBody(e).waistHip, better: 'down' },
      { get label() { return t('body.density'); }, unit: '', value: (e) => e.bodyDensity },
      { get label() { return t('body.sumSf'); }, unit: 'mm', value: (e) => deriveBody(e).skinfoldSum, better: 'down' },
      { get label() { return t('body.ama'); }, unit: 'cm²', value: (e) => deriveBody(e).armMuscleArea, better: 'up' },
      { get label() { return t('body.afa'); }, unit: 'cm²', value: (e) => deriveBody(e).armFatArea, better: 'down' },
    ],
  },
  {
    get title() { return t('body.circ'); },
    rows: [
      { get label() { return t('body.chest'); }, unit: 'cm', value: (e) => e.chest },
      { get label() { return t('body.waist'); }, unit: 'cm', value: (e) => e.waist, better: 'down' },
      { get label() { return t('body.hips'); }, unit: 'cm', value: (e) => e.hips },
      { get label() { return t('body.thigh'); }, unit: 'cm', value: (e) => e.thigh },
      { get label() { return t('body.arm'); }, unit: 'cm', value: (e) => e.arm },
    ],
  },
  {
    get title() { return t('body.skinfolds'); },
    rows: SKINFOLD_SITES.map(({ key, label }) => ({
      label, unit: 'mm', value: (e: BodyEntry) => e.skinfolds?.[key], better: 'down' as const,
    })),
  },
];

const fmt = (n: number, unit: string) => `${n.toFixed(2)}${unit ? ` ${unit}` : ''}`;

/** Side-by-side of the two most recent entries that carry skinfold data, like a clinic's comparison report. */
export function BodyComparison({ entries }: { entries: BodyEntry[] }) {
  const height = useBodyStore((s) => s.profile.height);
  const assessed = entries
    .filter((e) => e.skinfolds && Object.keys(e.skinfolds).length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (assessed.length === 0) return null;

  const [latest, previous] = assessed;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
      <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-3">
        {t('body.assessment')}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500 dark:text-slate-400">
              <th className="text-left font-medium py-1.5" />
              {previous && <th className="text-right font-medium py-1.5 px-2">{formatDate(previous.date)}</th>}
              <th className="text-right font-medium py-1.5 px-2">{formatDate(latest.date)}</th>
              {previous && <th className="text-right font-medium py-1.5 pl-2">{t('body.change')}</th>}
            </tr>
          </thead>
          {GROUPS.map((group, gi) => (
            <tbody key={gi}>
              {group.title && (
                <tr>
                  <td colSpan={4} className="pt-4 pb-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                    {group.title}
                  </td>
                </tr>
              )}
              {group.rows.map((row) => {
                const cur = row.value(latest, height);
                const prev = previous ? row.value(previous, height) : undefined;
                if (cur == null && prev == null) return null;
                const delta = cur != null && prev != null ? Number((cur - prev).toFixed(2)) : undefined;
                const good = delta != null && delta !== 0 && row.better && (row.better === 'down' ? delta < 0 : delta > 0);
                const bad = delta != null && delta !== 0 && row.better && !good;
                return (
                  <tr key={`${row.label}-${row.unit}`} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 text-slate-700 dark:text-slate-200 font-medium">{row.label}</td>
                    {previous && (
                      <td className="py-1.5 px-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {prev != null ? fmt(prev, row.unit) : '—'}
                      </td>
                    )}
                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-800 dark:text-slate-100">
                      {cur != null ? fmt(cur, row.unit) : '—'}
                    </td>
                    {previous && (
                      <td
                        className={`py-1.5 pl-2 text-right tabular-nums text-xs ${
                          good ? 'text-emerald-600 dark:text-emerald-400'
                            : bad ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {delta == null || delta === 0 ? '' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
