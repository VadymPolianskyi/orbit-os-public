import { useId, type CSSProperties } from 'react';
import { TANK_ADDED, TANK_BEFORE, fmtLiters, pctOf } from './tankFormat';
import './garage.css';
import { t } from '../../i18n';

const TOP = 44;
const BOTTOM = 204;
const H = BOTTOM - TOP;
const BODY = 'M66 44 H254 Q282 44 286 70 L292 176 Q293 204 264 204 H176 Q164 204 160 194 Q154 184 144 184 H128 Q118 184 113 194 Q108 204 96 204 H60 Q32 204 33 176 L38 70 Q41 44 66 44 Z';
const NECK = 'M236 48 L250 14 H276 L266 50 Z';
// Two 80px periods wider than the tank, so sliding by one period loops without a seam.
const WAVE = `M0 0 ${'q20 -5 40 0 t40 0 '.repeat(5)}V${H + 40} H0 Z`;

interface Props {
  capacity: number;
  /** null = just a level (today), nothing being filled. */
  before: number | null;
  /** null = level unknown: an empty tank with a question mark. */
  after: number | null;
}

export function TankGraphic({ capacity, before, after }: Props) {
  const id = useId();
  const y = (liters: number) => TOP + H * (1 - liters / capacity);
  const move = (from: number, to: number) => ({ '--tank-from': `${from}px`, '--tank-to': `${to}px` }) as CSSProperties;
  const label = after === null
    ? t('garage.tank.unknown')
    : before === null
      ? t('garage.tank.ariaNow', { after: pctOf(after, capacity) })
      : t('garage.tank.aria', { before: pctOf(before, capacity), after: pctOf(after, capacity) });
  const added = before !== null && after !== null ? after - before : 0;
  // A label only goes inside a layer tall enough to hold it.
  const fits = (liters: number) => (liters / capacity) * H >= 26;

  return (
    <svg viewBox="0 0 330 214" role="img" aria-label={label} className="w-full">
      <defs>
        <clipPath id={id}>
          <path d={BODY} />
        </clipPath>
      </defs>
      <path d={NECK} className="fill-slate-200 stroke-slate-300 dark:fill-slate-700 dark:stroke-slate-600" strokeWidth={2} />
      <rect x={246} y={6} width={34} height={9} rx={3} className="fill-slate-400 dark:fill-slate-500" />
      <path d={BODY} className="fill-slate-100 dark:fill-slate-800" />

      <g clipPath={`url(#${id})`}>
        {after !== null && added > 0 && <rect x={252} y={TOP} width={6} height={H} rx={3} fill={TANK_ADDED} className="tank-pour" />}
        {after !== null && after > 0 && (
          <g className="tank-rise" style={move(y(before ?? 0), y(after))}>
            <path d={WAVE} fill={before === null ? TANK_BEFORE : TANK_ADDED} className="tank-wave" />
          </g>
        )}
        {before !== null && before > 0 && (
          <g style={{ transform: `translateY(${y(before)}px)` }}>
            <path d={WAVE} fill={TANK_BEFORE} className="tank-wave-slow stroke-white dark:stroke-slate-900" strokeWidth={2} />
          </g>
        )}
      </g>
      <path d={BODY} fill="none" className="stroke-slate-300 dark:stroke-slate-600" strokeWidth={4} />

      {[0, 0.25, 0.5, 0.75, 1].map((f, i) => (
        <g key={f}>
          <line x1={296} x2={i % 2 ? 302 : 306} y1={y(f * capacity)} y2={y(f * capacity)} className="stroke-slate-400 dark:stroke-slate-500" strokeWidth={2} />
          {i % 2 === 0 && (
            <text x={310} y={y(f * capacity) + 4} fontSize={12} className="fill-slate-500 dark:fill-slate-400">
              {['E', '½', 'F'][i / 2]}
            </text>
          )}
        </g>
      ))}

      <g fontSize={17} fontWeight={700} textAnchor="middle" className="tabular-nums">
        {after === null && <text x={162} y={132} fontSize={44} className="fill-slate-400 dark:fill-slate-500">?</text>}
        {after !== null && before === null && (
          <text x={162} y={fits(after) ? y(after / 2) + 2 : y(after) - 14} className={fits(after) ? 'fill-white' : 'fill-slate-700 dark:fill-slate-200'}>
            {fmtLiters(after)}
          </text>
        )}
        {before !== null && fits(added) && <text x={162} y={y(before + added / 2) + 6} fill="#451a03">+{fmtLiters(added)}</text>}
        {before !== null && fits(before) && <text x={162} y={y(before / 2) + 2} className="fill-white">{fmtLiters(before)}</text>}
      </g>
    </svg>
  );
}
