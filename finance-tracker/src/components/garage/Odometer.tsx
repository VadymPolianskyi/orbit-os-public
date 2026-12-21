import { useEffect, useState } from 'react';

/** Mechanical rolling odometer: each digit column slides to its value. */
export function Odometer({ km, digits = 6 }: { km: number; digits?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(Math.max(0, Math.round(km))), 250);
    return () => clearTimeout(t);
  }, [km]);

  const str = String(shown).padStart(digits, '0').slice(-Math.max(digits, String(shown).length));
  return (
    <span className="inline-flex items-center gap-[3px] font-mono tabular-nums" aria-label={`${km.toLocaleString('pt-BR')} km`}>
      {str.split('').map((d, i) => (
        <span key={i} className="rounded-md bg-slate-900/85 px-1.5 py-1 text-xl text-white shadow-inner ring-1 ring-white/10">
          <span className="garage-digit align-top" style={{ lineHeight: '1em' }}>
            <span style={{ transform: `translateY(-${Number(d)}em)` }} aria-hidden>
              {'0123456789'.split('').map((n) => (
                <span key={n} className="block" style={{ height: '1em', lineHeight: '1em' }}>
                  {n}
                </span>
              ))}
            </span>
          </span>
        </span>
      ))}
      <span className="ml-1.5 text-xs font-semibold uppercase tracking-wider text-white/80">km</span>
    </span>
  );
}
