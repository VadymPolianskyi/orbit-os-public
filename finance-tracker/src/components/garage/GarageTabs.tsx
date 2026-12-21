import { GARAGE_TABS, type GarageTab } from './tabDefs';

/** One vehicle's areas. Badges count what's planned there. */
export function GarageTabs({ tab, onChange, badges }: { tab: GarageTab; onChange: (t: GarageTab) => void; badges: Partial<Record<GarageTab, number>> }) {
  return (
    <div role="tablist" className="-mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1 dark:border-slate-800">
      {GARAGE_TABS.map((t) => {
        const active = t.id === tab;
        const badge = badges[t.id];
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`relative flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition ${
              active ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 hover:dark:text-slate-200'
            }`}
          >
            <span>{t.icon}</span>
            {t.label}
            {!!badge && (
              <span className="rounded-full bg-blue-100 px-1.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-400/15 dark:text-blue-300">{badge}</span>
            )}
            {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-blue-600 dark:bg-blue-400" />}
          </button>
        );
      })}
    </div>
  );
}
