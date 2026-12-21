import { Gauge, Pencil } from 'lucide-react';
import type { Vehicle } from '../../types';
import { useTheme } from '../../hooks/useTheme';
import { HondaHrvIllustration } from './HondaHrvIllustration';
import { MotoIllustration } from './MotoIllustration';
import { Odometer } from './Odometer';
import './garage.css';
import { t } from '../../i18n';

interface Props {
  vehicle: Vehicle;
  km: number;
  onUpdateKm: () => void;
  onEdit: () => void;
}

const STARS = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 37) % 100,
  y: (i * 23) % 55,
  d: (i % 5) * 0.6,
  s: i % 3 === 0 ? 2 : 1,
}));

function Hills({ fill, opacity, d }: { fill: string; opacity: number; d: string }) {
  // Two copies side by side so translateX(-50%) loops seamlessly.
  return (
    <svg viewBox="0 0 1600 120" preserveAspectRatio="none" className="h-full w-[200%]">
      <path d={d} fill={fill} opacity={opacity} />
      <path d={d} fill={fill} opacity={opacity} transform="translate(800 0)" />
    </svg>
  );
}

/**
 * The page's centrepiece: the vehicle drives into a parallax scene (sky,
 * clouds or stars, hills, a moving road) and keeps cruising. Day in light
 * mode, night in dark. A sold vehicle is parked, greyed, with a ribbon.
 */
export function VehicleHero({ vehicle, km, onUpdateKm, onEdit }: Props) {
  const { theme } = useTheme();
  const night = theme === 'dark';
  const moving = !vehicle.sold;
  const subtitle = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ');

  return (
    <div
      className={`garage-scene relative h-80 overflow-hidden rounded-3xl shadow-lg ring-1 ring-black/5 dark:ring-white/10 ${
        moving ? '' : 'garage-still'
      } ${
        night
          ? 'bg-gradient-to-b from-[#020617] via-[#0b1438] to-[#1e1b4b]'
          : 'bg-gradient-to-b from-sky-300 via-sky-100 to-amber-50'
      }`}
    >
      {/* sun / moon */}
      <div
        className={`absolute right-[34%] top-6 h-14 w-14 rounded-full garage-float ${
          night ? 'bg-slate-100 shadow-[0_0_40px_10px_rgba(226,232,240,0.25)]' : 'bg-amber-200 shadow-[0_0_60px_20px_rgba(253,230,138,0.7)]'
        }`}
      />
      {night &&
        STARS.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white garage-twinkle"
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s` }}
          />
        ))}

      {/* clouds */}
      {!night && (
        <div className="absolute inset-x-0 top-6 h-20 garage-scroll-slow w-[200%] flex">
          {[0, 1].map((k) => (
            <div key={k} className="relative w-1/2">
              <span className="absolute left-[10%] top-2 h-6 w-24 rounded-full bg-white/80 blur-[1px]" />
              <span className="absolute left-[14%] -top-1 h-8 w-12 rounded-full bg-white/80" />
              <span className="absolute left-[55%] top-8 h-5 w-20 rounded-full bg-white/70" />
              <span className="absolute left-[80%] top-1 h-6 w-28 rounded-full bg-white/75" />
            </div>
          ))}
        </div>
      )}

      {/* hills — far and near layers */}
      <div className="absolute inset-x-0 bottom-16 h-28 overflow-hidden">
        <div className="h-full garage-scroll-slow">
          <Hills
            fill={night ? '#1e293b' : '#86efac'}
            opacity={night ? 0.9 : 0.55}
            d="M0 120 L0 70 Q100 10 220 60 T460 50 T680 70 L800 60 L800 120 Z"
          />
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-16 h-16 overflow-hidden">
        <div className="h-full garage-scroll-mid">
          <Hills
            fill={night ? '#0f172a' : '#4ade80'}
            opacity={night ? 1 : 0.6}
            d="M0 120 L0 80 Q120 30 260 75 T520 70 T800 80 L800 120 Z"
          />
        </div>
      </div>

      {/* road */}
      <div className={`absolute inset-x-0 bottom-0 h-16 ${night ? 'bg-slate-800' : 'bg-slate-600'}`}>
        <div className={`absolute inset-x-0 top-0 h-1 ${night ? 'bg-slate-600' : 'bg-slate-400'}`} />
        <div className="absolute inset-x-0 top-[26px] h-1 overflow-hidden">
          <div className="garage-scroll-fast flex w-[200%] gap-10">
            {Array.from({ length: 60 }, (_, i) => (
              <span key={i} className="h-1 w-10 flex-shrink-0 rounded bg-amber-200/80" />
            ))}
          </div>
        </div>
      </div>

      {/* the vehicle */}
      <div className="absolute bottom-3 left-1/2 w-[min(560px,70%)] -translate-x-1/2">
        <div className={moving ? 'garage-drive-in' : ''}>
          {vehicle.kind === 'moto' ? (
            <MotoIllustration color={vehicle.color} moving={moving} className={`w-full ${moving ? '' : 'grayscale-[60%] opacity-80'}`} />
          ) : (
            <HondaHrvIllustration color={vehicle.color} moving={moving} className={`w-full ${moving ? '' : 'grayscale-[60%] opacity-80'}`} />
          )}
        </div>
      </div>

      {vehicle.sold && (
        <div className="absolute right-[-48px] top-6 rotate-45 bg-rose-600 px-14 py-1 text-xs font-bold uppercase tracking-widest text-white shadow">
          {t('garage.hero.sold')}
        </div>
      )}

      {/* overlay: identity */}
      <div className="absolute left-6 top-5 garage-rise">
        <p className={`text-xs font-semibold uppercase tracking-[0.2em] ${night ? 'text-sky-300/80' : 'text-sky-900/60'}`}>{subtitle}</p>
        <div className="flex items-center gap-2">
          <h2 className={`text-3xl font-black tracking-tight ${night ? 'text-white' : 'text-slate-900'}`}>{vehicle.name}</h2>
          <button
            onClick={onEdit}
            title={t('garage.hero.edit')}
            className={`rounded-lg p-1.5 transition-colors ${night ? 'text-white/60 hover:bg-white/10 hover:text-white' : 'text-slate-600 hover:bg-white/60'}`}
          >
            <Pencil size={14} />
          </button>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {vehicle.colorName && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 backdrop-blur dark:bg-white/10 dark:text-slate-200">
              <span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: vehicle.color }} />
              {vehicle.colorName}
            </span>
          )}
          {vehicle.plate && (
            <span className="rounded-md border-2 border-slate-800 bg-white px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-slate-900">
              {vehicle.plate}
            </span>
          )}
        </div>
      </div>

      {/* overlay: odometer */}
      <div className="absolute right-5 top-5 flex flex-col items-end gap-2 garage-rise" style={{ animationDelay: '0.2s' }}>
        <div className="rounded-2xl bg-slate-950/60 px-3 py-2 backdrop-blur-md ring-1 ring-white/10">
          <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-white/60">
            <Gauge size={11} /> {t('garage.hero.odometer')}
          </p>
          <Odometer km={km} />
        </div>
        {!vehicle.sold && (
          <button
            onClick={onUpdateKm}
            className="rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur transition hover:bg-white dark:bg-white/15 dark:text-white hover:dark:bg-white/25"
          >
            {t('garage.hero.updateKm')}
          </button>
        )}
      </div>
    </div>
  );
}
