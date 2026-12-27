import type { ReactNode } from 'react';
import type { HousePart } from '../../types/projects';
import type { PartState } from '../../selectors/houseSelectors';
import { t } from '../../i18n';

const GROUND = 340;
/** Boards, bars or posts at even steps. */
const steps = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/**
 * A one-storey house with a tiled gable roof, cut open below the ground line. Every part is
 * always in the picture; its state decides if it is hidden, faint with a dashed outline (under
 * way) or solid. Back to front, so the order here is about depth, not about building.
 */
export function HouseDrawing({ states, color, label }: { states: Partial<Record<HousePart, PartState>>; color: string; label: string }) {
  const st = (p: HousePart): PartState => states[p] ?? 'none';
  const ready = (p: HousePart) => st(p) === 'ready';
  const part = (id: HousePart, children: ReactNode, hidden = false) => {
    const s = hidden ? 'none' : st(id);
    return (
      <g data-part={id} data-state={st(id)} className="transition-all duration-700 motion-reduce:transition-none"
        style={{ opacity: s === 'ready' ? 1 : s === 'building' ? 0.5 : 0, transform: s === 'none' ? 'translateY(-14px)' : 'none' }}
        {...(s === 'building' ? { stroke: color, strokeWidth: 2, strokeDasharray: '5 4' } : {})}>
        {s !== 'none' && <title>{t(`proj.house.part.${id}`)}</title>}
        {children}
      </g>
    );
  };
  // The site hut, sign and drawing sheet go away once the house is finished.
  const over = ready('finish');

  return (
    <svg viewBox="0 0 900 430" role="img" aria-label={label} className="w-full h-auto block rounded-xl">
      <rect width="900" height="430" className="fill-sky-100 dark:fill-slate-800" />
      <circle cx="800" cy="62" r="26" className="fill-amber-300 dark:fill-slate-300" />
      <path d="M0 300 Q130 235 290 285 T600 270 T900 290 V340 H0 Z" className="fill-emerald-200 dark:fill-slate-700" />
      <rect y={GROUND} width="900" height="90" className="fill-amber-800/60 dark:fill-stone-700" />
      <rect y={GROUND} width="900" height="8" className="fill-lime-700/50 dark:fill-lime-900" />

      {part('fence', <g className="fill-stone-500 dark:fill-stone-400">
        {steps(14, 878, 24).map((x) => <rect key={x} x={x} y="296" width="4" height="46" />)}
        <rect x="14" y="304" width="868" height="3" /><rect x="14" y="324" width="868" height="3" />
      </g>)}
      {part('garden', <g>
        <rect y={GROUND - 3} width="900" height="12" className="fill-green-500 dark:fill-green-700" />
        <rect x="62" y="270" width="10" height="70" className="fill-amber-900 dark:fill-amber-800" />
        <circle cx="67" cy="248" r="36" className="fill-green-600 dark:fill-green-700" /><circle cx="44" cy="268" r="22" className="fill-green-500 dark:fill-green-600" />
        <rect x="815" y="256" width="11" height="84" className="fill-amber-900 dark:fill-amber-800" />
        <circle cx="820" cy="228" r="40" className="fill-green-600 dark:fill-green-700" /><circle cx="846" cy="252" r="24" className="fill-green-500 dark:fill-green-600" />
        {[112, 772, 868].map((x) => <circle key={x} cx={x} cy="332" r="13" className="fill-green-700 dark:fill-green-600" />)}
        {[106, 118, 766, 778].map((x) => <circle key={x} cx={x} cy="328" r="3" className="fill-pink-400" />)}
      </g>)}
      {part('land', <g>
        {[24, 128, 756, 872].map((x) => <g key={x}><rect x={x} y="316" width="5" height="26" className="fill-amber-700" /><path d={`M${x + 5} 316 l14 5 l-14 5 Z`} className="fill-red-500" /></g>)}
        <path d="M26 334 H874" fill="none" className="stroke-red-400" strokeWidth="1.5" strokeDasharray="6 5" />
      </g>, over)}
      {part('design', <g fill="none" className="stroke-blue-500 dark:stroke-blue-300" strokeWidth="2" strokeDasharray="3 5">
        <path d="M330 340 V232 H610 V340 M304 240 L470 146 L636 240 M610 236 L746 264 M730 262 V340" />
        <rect x="418" y="256" width="96" height="78" /><rect x="350" y="262" width="46" height="42" />
      </g>, over)}

      {part('site', <g>
        <path d="M296 342 L316 332 H748 L768 342 Z" className="fill-amber-700 dark:fill-amber-800" />
        {!over && <g><rect x="196" y="292" width="84" height="48" rx="2" className="fill-orange-500 dark:fill-orange-600" />{steps(206, 270, 12).map((x) => <rect key={x} x={x} y="298" width="3" height="36" className="fill-orange-700" />)}</g>}
      </g>)}
      {part('utilities', <g>
        <path d="M470 342 V392 H236" fill="none" className="stroke-sky-500" strokeWidth="6" />
        <path d="M560 342 V406 H700" fill="none" className="stroke-orange-600 dark:stroke-orange-400" strokeWidth="7" />
        <rect x="196" y="372" width="42" height="42" rx="6" className="fill-sky-400" />
        <rect x="700" y="388" width="50" height="32" rx="6" className="fill-stone-500" />
        <rect x="768" y="168" width="7" height="174" className="fill-stone-600 dark:fill-stone-400" /><rect x="752" y="178" width="39" height="5" className="fill-stone-600 dark:fill-stone-400" />
        <path d="M756 182 Q690 226 622 232" fill="none" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="2" />
      </g>)}
      {part('pool', <g>
        <path d="M764 341 H890 V376 H824 L804 364 H764 Z" className="fill-slate-200 dark:fill-slate-400" />
        <path d="M770 345 H884 V370 H826 L806 358 H770 Z" className="fill-cyan-400 dark:fill-cyan-500" />
      </g>)}
      {part('foundation', <g className="fill-stone-400 dark:fill-stone-500">
        <rect x="322" y="330" width="296" height="12" />
        {[330, 396, 462, 528, 594].map((x) => <path key={x} d={`M${x} 342 h16 v20 h8 v10 h-32 v-10 h8 Z`} />)}
      </g>)}
      {part('structure', <g className="fill-stone-500 dark:fill-stone-400">
        {[330, 400, 526, 598].map((x) => <rect key={x} x={x} y="232" width="12" height="98" />)}
        <rect x="330" y="230" width="280" height="10" />
        <path d="M326 236 L470 156 L614 236 L602 236 L470 163 L338 236 Z" /><rect x="466" y="160" width="8" height="72" />
      </g>)}
      {part('walls', <g>
        <path d="M330 330 V227 L470 149 L610 227 V330 Z" className="fill-orange-400 dark:fill-orange-700" />
        {steps(246, 318, 12).map((y) => <rect key={y} x="330" y={y} width="280" height="1.5" className="fill-orange-600/60 dark:fill-orange-900" />)}
        <rect x="418" y="256" width="96" height="74" className="fill-slate-700 dark:fill-slate-900" /><rect x="350" y="262" width="46" height="42" className="fill-slate-700 dark:fill-slate-900" /><rect x="534" y="262" width="36" height="68" className="fill-slate-700 dark:fill-slate-900" />
      </g>)}
      {part('finish', <g>
        <path fillRule="evenodd" d="M330 330 V227 L470 149 L610 227 V330 Z M418 256 V330 H514 V256 Z M350 262 V304 H396 V262 Z M534 262 V330 H570 V262 Z" className="fill-amber-50 dark:fill-stone-300" />
        <rect x="322" y="326" width="296" height="6" className="fill-stone-500" />
      </g>)}
      {part('windows', <g>
        <path d="M418 256 H514 V330 H418 Z M350 262 H396 V304 H350 Z" className="fill-sky-300 dark:fill-sky-900" />
        <g className="fill-amber-900 dark:fill-amber-700">
          {[416, 447, 478, 510].map((x) => <rect key={x} x={x} y="256" width="5" height="74" />)}<rect x="416" y="253" width="99" height="5" />
          <rect x="348" y="259" width="50" height="5" /><rect x="348" y="302" width="50" height="5" /><rect x="371" y="262" width="4" height="42" />
          <rect x="534" y="262" width="36" height="68" />
        </g>
        <circle cx="564" cy="298" r="2.5" className="fill-amber-300" />
      </g>)}
      {part('furniture', <g>
        <rect x="426" y="308" width="46" height="18" rx="4" className="fill-teal-600" /><rect x="426" y="298" width="46" height="12" rx="4" className="fill-teal-700" />
        <rect x="492" y="284" width="3" height="42" className="fill-slate-700 dark:fill-slate-300" /><path d="M484 286 L489 272 H498 L503 286 Z" className="fill-amber-300" />
        <path d="M353 264 H364 Q362 286 353 302 Z M393 264 H382 Q384 286 393 302 Z" className="fill-rose-300" />
      </g>)}
      {part('climate', <g>
        <rect x="576" y="244" width="30" height="22" rx="2" className="fill-white dark:fill-slate-200" /><circle cx="588" cy="255" r="7" className="fill-slate-400" /><rect x="598" y="248" width="5" height="14" className="fill-slate-300" />
      </g>)}
      {part('veranda', <g>
        <rect x="612" y="328" width="130" height="8" className="fill-amber-700" />
        <rect x="668" y="250" width="7" height="80" className="fill-amber-800" /><rect x="730" y="262" width="7" height="68" className="fill-amber-800" />
        <path d="M694 330 V296 H722 V330 Z M702 296 V236 H714 V296 Z" className="fill-red-800 dark:fill-red-700" /><rect x="698" y="302" width="20" height="12" className="fill-amber-400" />
        <path d="M604 224 L752 260 V269 L604 235 Z" className="fill-red-600 dark:fill-red-700" />
      </g>)}
      {part('roof', <g>
        <path d="M470 138 L640 234 V247 L470 153 L300 247 V234 Z" className="fill-red-600 dark:fill-red-700" />
        <path d="M470 138 L640 234 V238 L470 143 L300 238 V234 Z" className="fill-red-800 dark:fill-red-500" />
      </g>)}
      {part('driveway', <g>
        <path d="M126 338 H322 V347 H126 Z" className="fill-stone-300 dark:fill-stone-500" />
        {steps(134, 314, 15).map((x) => <circle key={x} cx={x} cy="342" r="2" className="fill-stone-500 dark:fill-stone-300" />)}
      </g>)}
      {part('carport', <g>
        <rect x="142" y="268" width="50" height="70" className="fill-amber-100 dark:fill-stone-400" /><rect x="156" y="288" width="24" height="50" className="fill-amber-800" />
        <rect x="212" y="256" width="7" height="82" className="fill-amber-800" /><rect x="300" y="248" width="7" height="90" className="fill-amber-800" />
        <path d="M130 262 L312 234 V245 L130 273 Z" className="fill-red-600 dark:fill-red-700" />
        <path d="M224 326 V314 L236 311 L246 299 H272 L282 311 L294 314 V326 Z" className="fill-blue-600 dark:fill-blue-500" /><circle cx="240" cy="328" r="8" className="fill-slate-800" /><circle cx="278" cy="328" r="8" className="fill-slate-800" />
      </g>)}
      {part('permits', <g>
        <rect x="90" y="306" width="4" height="36" className="fill-stone-600 dark:fill-stone-400" /><rect x="66" y="280" width="52" height="32" rx="2" className="fill-white dark:fill-slate-100" />
        <path d="M80 296 l8 8 l16 -16" fill="none" strokeWidth="4" className="stroke-emerald-600" />
      </g>, over)}
    </svg>
  );
}
