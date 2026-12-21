import { useId } from 'react';
import { shade } from './format';

interface Props {
  color: string;
  /** Wheels spin, body bobs, specular sweep and headlight pulse. */
  moving?: boolean;
  className?: string;
}

// Side profile, facing right. Ground at y=236, wheels at x=160/480.
const BODY =
  'M64 198 L60 160 Q58 128 80 118 L100 110 Q140 76 214 70 L398 66 Q430 68 456 92 L480 112 ' +
  'Q548 116 580 132 Q597 139 599 158 L599 182 Q598 195 586 198 L530 198 A50 50 0 0 0 430 198 ' +
  'L210 198 A50 50 0 0 0 110 198 Z';
const GLASS = 'M112 118 Q146 86 214 80 L396 77 Q420 79 440 100 L452 113 L330 117 L120 124 Z';

function Wheel({ cx, moving, ids }: { cx: number; moving: boolean; ids: { rim: string; tyre: string } }) {
  return (
    <g>
      <circle cx={cx} cy={198} r={39} fill={`url(#${ids.tyre})`} />
      <circle cx={cx} cy={198} r={39} fill="none" stroke="#0b0f17" strokeWidth={2} />
      <g className={moving ? 'garage-wheel' : undefined}>
        <circle cx={cx} cy={198} r={25} fill={`url(#${ids.rim})`} />
        {[0, 72, 144, 216, 288].map((a) => (
          <path
            key={a}
            d={`M${cx - 3} ${198 - 6} L${cx - 6} ${198 - 23} Q${cx} ${198 - 25.5} ${cx + 6} ${198 - 23} L${cx + 3} ${198 - 6} Z`}
            fill="#e2e8f0"
            stroke="#94a3b8"
            strokeWidth={0.6}
            transform={`rotate(${a} ${cx} 198)`}
          />
        ))}
        <circle cx={cx} cy={198} r={7} fill="#cbd5e1" stroke="#64748b" strokeWidth={1} />
        <circle cx={cx} cy={198} r={2.5} fill="#475569" />
      </g>
    </g>
  );
}

/**
 * A Honda HR-V (2nd gen, 2021) drawn as a stylised side view: the coupé-like
 * falling roofline, rear door handle hidden in the C-pillar, black wheel-arch
 * cladding, roof rails and slim LED headlight. Pure SVG so it themes, scales
 * and animates without any asset.
 */
export function HondaHrvIllustration({ color, moving = true, className }: Props) {
  const uid = useId().replace(/:/g, '');
  const id = (k: string) => `hrv-${k}-${uid}`;
  const light = shade(color, 0.35);
  const dark = shade(color, -0.45);

  return (
    <svg viewBox="0 0 640 260" className={className} role="img" aria-label="Honda HR-V">
      <defs>
        <linearGradient id={id('paint')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.45" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={id('glass')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f172a" />
          <stop offset="0.55" stopColor="#1e293b" />
          <stop offset="0.7" stopColor="#64748b" stopOpacity="0.9" />
          <stop offset="1" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={id('sweep')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id('rim')}>
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="1" stopColor="#64748b" />
        </radialGradient>
        <radialGradient id={id('tyre')}>
          <stop offset="0.6" stopColor="#1f2937" />
          <stop offset="1" stopColor="#030712" />
        </radialGradient>
        <radialGradient id={id('beam')} cx="0" cy="0.5" r="1">
          <stop offset="0" stopColor="#fef9c3" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fef9c3" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id('clip')}>
          <path d={BODY} />
        </clipPath>
      </defs>

      {/* ground shadow */}
      <ellipse cx={330} cy={238} rx={270} ry={9} fill="#000" opacity={0.22} />

      <g className={moving ? 'garage-bob' : undefined}>
        {/* headlight beam */}
        <path d="M596 146 L640 128 L640 178 Z" fill={`url(#${id('beam')})`} className={moving ? 'garage-glow' : undefined} opacity={0.7} />

        {/* wheel wells, so the scene never shows through the arches */}
        <path d="M110 198 A50 50 0 0 1 210 198 Z M430 198 A50 50 0 0 1 530 198 Z" fill="#0b0f17" />

        {/* body */}
        <path d={BODY} fill={`url(#${id('paint')})`} stroke={dark} strokeWidth={1.5} />

        {/* roof rails */}
        <path d="M214 66 L398 62" stroke="#111827" strokeWidth={4} strokeLinecap="round" />
        <path d="M232 66 L232 70 M380 63 L380 67" stroke="#111827" strokeWidth={3} />

        {/* glasshouse with B/C pillars */}
        <path d={GLASS} fill={`url(#${id('glass')})`} />
        <path d="M300 79 L304 119" stroke="#0b0f17" strokeWidth={7} />
        <path d="M206 82 Q196 100 192 122" stroke="#0b0f17" strokeWidth={9} fill="none" />
        {/* hidden rear door handle, in the C-pillar */}
        <rect x={194} y={88} width={6} height={14} rx={2} fill="#334155" />

        {/* character line and door cuts */}
        <path d="M88 146 Q300 132 584 138" stroke={light} strokeOpacity={0.55} strokeWidth={2} fill="none" />
        <path d="M92 156 Q300 144 586 150" stroke={dark} strokeOpacity={0.35} strokeWidth={1.5} fill="none" />
        <path d="M304 121 L300 192 M446 114 Q440 150 432 176" stroke={dark} strokeOpacity={0.7} strokeWidth={1.3} fill="none" />
        <path d="M190 124 Q188 160 210 190" stroke={dark} strokeOpacity={0.5} strokeWidth={1.3} fill="none" />
        {/* front door handle */}
        <rect x={386} y={132} width={22} height={5} rx={2.5} fill={dark} opacity={0.75} />

        {/* mirror */}
        <path d="M448 104 Q466 98 470 110 L456 116 Z" fill={color} stroke={dark} strokeWidth={1} />

        {/* lower cladding and arch trims */}
        <path d="M64 198 L110 198 M210 198 L430 198 M530 198 L586 198" stroke="#1f2937" strokeWidth={10} />
        <path d="M108 198 A52 52 0 0 1 212 198 M428 198 A52 52 0 0 1 532 198" stroke="#1f2937" strokeWidth={7} fill="none" />
        <path d="M222 188 L420 188" stroke="#94a3b8" strokeOpacity={0.5} strokeWidth={1.5} />

        {/* lights */}
        <path d="M560 136 Q584 138 596 148 L594 154 Q576 148 556 146 Z" fill="#e0f2fe" className={moving ? 'garage-glow' : undefined} />
        <path d="M560 136 Q584 138 596 148" stroke="#38bdf8" strokeWidth={1.5} fill="none" />
        <path d="M62 128 Q72 120 88 118 L90 128 Q74 132 62 140 Z" fill="#ef4444" />
        <path d="M62 128 Q72 120 88 118" stroke="#fecaca" strokeWidth={1} fill="none" />
        {/* grille hint and fog */}
        <path d="M584 160 L598 162 L598 172 L584 170 Z" fill="#111827" />
        <path d="M576 182 L592 183" stroke="#e2e8f0" strokeWidth={2} strokeLinecap="round" />
        {/* badge */}
        <circle cx={590} cy={155} r={2} fill="#e2e8f0" />

        {/* specular sweep, clipped to the body */}
        <g clipPath={`url(#${id('clip')})`}>
          <g transform="skewX(-18)">
            <rect x={0} y={40} width={220} height={170} fill={`url(#${id('sweep')})`} className={moving ? 'garage-sweep' : undefined} />
          </g>
        </g>
      </g>

      <Wheel cx={160} moving={moving} ids={{ rim: id('rim'), tyre: id('tyre') }} />
      <Wheel cx={480} moving={moving} ids={{ rim: id('rim'), tyre: id('tyre') }} />
    </svg>
  );
}
