import { shade } from './format';
import { t } from '../../i18n';

interface Props {
  color: string;
  moving?: boolean;
  className?: string;
}

function Wheel({ cx, moving }: { cx: number; moving: boolean }) {
  return (
    <g>
      <circle cx={cx} cy={196} r={40} fill="none" stroke="#111827" strokeWidth={11} />
      <g className={moving ? 'garage-wheel' : undefined}>
        <circle cx={cx} cy={196} r={33} fill="none" stroke="#94a3b8" strokeWidth={2} />
        {[0, 60, 120].map((a) => (
          <path key={a} d={`M${cx} 165 L${cx} 227`} stroke="#cbd5e1" strokeWidth={2.5} transform={`rotate(${a} ${cx} 196)`} />
        ))}
        <circle cx={cx} cy={196} r={6} fill="#e2e8f0" stroke="#475569" />
      </g>
    </g>
  );
}

/** A generic street motorcycle, side view facing right, for the Garagem hero. */
export function MotoIllustration({ color, moving = false, className }: Props) {
  const dark = shade(color, -0.4);
  return (
    <svg viewBox="0 0 640 260" className={className} role="img" aria-label={t('garage.moto')}>
      <ellipse cx={325} cy={238} rx={200} ry={8} fill="#000" opacity={0.2} />
      <g className={moving ? 'garage-bob' : undefined}>
        {/* swingarm + fork */}
        <path d="M210 196 L300 170" stroke="#334155" strokeWidth={8} strokeLinecap="round" />
        <path d="M440 196 L404 96" stroke="#94a3b8" strokeWidth={7} strokeLinecap="round" />
        {/* frame + engine */}
        <path d="M300 170 L330 110 L404 100 L380 170 Z" fill="#1f2937" />
        <rect x={300} y={140} width={70} height={42} rx={8} fill="#475569" />
        <path d="M310 182 Q260 210 200 200" stroke="#9ca3af" strokeWidth={6} fill="none" strokeLinecap="round" />
        {/* tank, seat, tail */}
        <path d="M322 108 Q350 76 404 86 L410 104 Q370 116 322 118 Z" fill={color} stroke={dark} strokeWidth={1.5} />
        <path d="M228 112 Q270 96 324 106 L322 120 Q270 124 232 124 Z" fill="#111827" />
        <path d="M210 112 L236 110 L232 124 L214 122 Z" fill={color} stroke={dark} />
        <path d="M206 114 L212 114 L212 120 L206 120 Z" fill="#ef4444" />
        {/* fairing, headlight, bars */}
        <path d="M404 86 Q440 80 446 108 L414 112 Z" fill={color} stroke={dark} />
        <circle cx={444} cy={104} r={6} fill="#fef9c3" className={moving ? 'garage-glow' : undefined} />
        <path d="M392 82 L420 70" stroke="#111827" strokeWidth={4} strokeLinecap="round" />
      </g>
      <Wheel cx={210} moving={moving} />
      <Wheel cx={440} moving={moving} />
    </svg>
  );
}
