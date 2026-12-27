import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Hammer, House, Pause, Play, Settings2 } from 'lucide-react';
import { housePlan, houseYears, looksLikeHouse, partState, suggestHouse, type PartPlan, type PartState } from '../../selectors/houseSelectors';
import { sortedStages, ymFromIndex, ymIndex } from '../../selectors/projectSelectors';
import { useProjectStore } from '../../store/projectStore';
import { HOUSE_PARTS, type HousePart, type Project, type Ym } from '../../types/projects';
import { Modal } from '../shared/Modal';
import { HouseDrawing } from './HouseDrawing';
import { AddButton, Card, FormButtons } from './ui';
import { brl0, ghostBtn, input, primaryBtn, rangeLabel, ymLabel } from './kit';
import { t } from '../../i18n';

const STEP_MS = 450;
const partName = (p: HousePart) => t(`proj.house.part.${p}`);

/** The house going up over the plan's years; an offer to set it up when the stages look like a house. */
export function HouseCard({ project: p, now }: { project: Project; now: Ym }) {
  const [editing, setEditing] = useState(false);
  if (!p.house && !looksLikeHouse(p)) return null;
  return (
    <Card title={p.house ? t('proj.house.title') : t('proj.house.setupTitle')} icon={<House size={16} />}
      action={p.house && <AddButton onClick={() => setEditing(true)}><Settings2 size={13} />{t('proj.house.edit')}</AddButton>}>
      {p.house ? <HouseYears project={p} now={now} /> : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">{t('proj.house.setupText')}</p>
          <button className={primaryBtn} onClick={() => setEditing(true)}>{t('proj.house.setup')}</button>
        </div>
      )}
      {editing && <HouseForm project={p} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function HouseYears({ project: p, now }: { project: Project; now: Ym }) {
  const parts = housePlan(p, now);
  const { years, undated, from, to } = houseYears(p, now);
  // null = the end of the plan, so the finished house shows first and follows changed dates.
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const at = Math.min(to, Math.max(from, picked ?? to));

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => (at >= to ? setPlaying(false) : setPicked(at + 1)), STEP_MS);
    return () => clearTimeout(id);
  }, [playing, at, to]);

  if (!parts.length) return <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.house.noParts')}</p>;

  const show = (i: number) => {
    setPlaying(false);
    setPicked(i);
  };
  const states = Object.fromEntries(parts.map((x) => [x.part, partState(x, at)])) as Partial<Record<HousePart, PartState>>;
  const names = (s: PartState) => parts.filter((x) => states[x.part] === s).map((x) => partName(x.part)).join(', ');
  const ym = ymFromIndex(at);
  const chip = (on: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium shrink-0 whitespace-nowrap ${on ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
  const endOf = (year: number) => Math.min(to, ymIndex(`${year}-12`));

  return (
    <div className="space-y-3">
      <div className="max-w-4xl mx-auto">
        <HouseDrawing states={states} color={p.color}
          label={t('proj.house.aria', { month: ymLabel(ym), ready: names('ready') || t('proj.house.none'), building: names('building') || t('proj.house.none') })} />
        <div className="flex items-center gap-3 mt-3">
          <button className="p-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 shrink-0 disabled:opacity-50" disabled={from === to}
            aria-label={playing ? t('proj.house.pause') : t('proj.house.play')} title={playing ? t('proj.house.pause') : t('proj.house.play')}
            onClick={() => {
              if (!playing && at >= to) setPicked(from);
              setPlaying(!playing);
            }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <input type="range" min={from} max={to} value={at} onChange={(e) => show(Number(e.target.value))} className="flex-1 min-w-0 accent-blue-600"
            aria-label={t('proj.house.month')} aria-valuetext={ymLabel(ym)} />
        </div>
        <div className="flex flex-wrap gap-1 mt-2" role="group" aria-label={t('proj.year')}>
          <button className={chip(at === ymIndex(now))} aria-pressed={at === ymIndex(now)} onClick={() => show(ymIndex(now))}>{t('proj.house.today')}</button>
          {years.map((y) => <button key={y.year} className={chip(at === endOf(y.year))} aria-pressed={at === endOf(y.year)} onClick={() => show(endOf(y.year))}>{y.year}</button>)}
        </div>
        <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
          <strong className="font-semibold">{ymLabel(ym)}</strong> · {t('proj.house.count', { ready: parts.filter((x) => states[x.part] === 'ready').length, total: parts.length })}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 min-h-[2rem]">{names('building') && t('proj.house.building', { parts: names('building') })}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
        {years.map((y) => (
          <section key={y.year} className={`rounded-xl border p-3 ${ym.startsWith(String(y.year)) ? 'border-blue-400 dark:border-blue-500' : 'border-slate-100 dark:border-slate-800'}`}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{y.year}</h3>
              {y.money > 0 && <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{t('proj.house.yearMoney', { amount: brl0(Math.round(y.money / 100) * 100) })}</span>}
            </div>
            <ul className="mt-2 space-y-1.5">
              {y.ready.map((x) => <PartLine key={x.part} project={p} x={x} state="ready" reached={states[x.part] === 'ready'} />)}
              {y.building.map((x) => <PartLine key={x.part} project={p} x={x} state="building" />)}
            </ul>
            {!y.ready.length && !y.building.length && <p className="text-xs text-slate-500 dark:text-slate-400">{t('proj.house.nothingReady')}</p>}
          </section>
        ))}
        {undated.length > 0 && (
          <section className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('proj.house.noDate')}</h3>
            <ul className="mt-2 space-y-1.5">{undated.map((x) => <PartLine key={x.part} project={p} x={x} state="none" />)}</ul>
          </section>
        )}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1"><Check size={13} className="text-emerald-600 dark:text-emerald-400" />{t('proj.house.legendReady')}</span>
        <span className="inline-flex items-center gap-1"><Hammer size={13} className="text-amber-600 dark:text-amber-400" />{t('proj.house.legendBuilding')}</span>
      </p>
    </div>
  );
}

/** `reached`: ready by the month the drawing shows, not only later. */
function PartLine({ project, x, state, reached }: { project: Project; x: PartPlan; state: PartState; reached?: boolean }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {state === 'ready' ? <Check size={15} className={`mt-0.5 shrink-0 ${reached ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'}`} /> : state === 'building' ? <Hammer size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" /> : <span className="w-[15px] shrink-0" />}
      <Link to={`/projects/${project.id}/stage/${x.stage.id}`} title={x.stage.name} className="flex-1 min-w-0 text-slate-700 dark:text-slate-200 hover:underline break-words">{partName(x.part)}</Link>
      {x.ready !== undefined && <span className="shrink-0 text-xs leading-5 text-slate-500 dark:text-slate-400">{ymLabel(ymFromIndex(x.ready))}</span>}
    </li>
  );
}

/** One row per part: the stage that builds it. Opens with suggestions the first time. */
function HouseForm({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const updateProject = useProjectStore((s) => s.updateProject);
  const suggested = () => Object.fromEntries(suggestHouse(p).map((r) => [r.id, r.stageId])) as Partial<Record<HousePart, string>>;
  const [links, setLinks] = useState<Partial<Record<HousePart, string>>>(() =>
    p.house ? Object.fromEntries(p.house.filter((r) => p.stages.some((s) => s.id === r.stageId)).map((r) => [r.id, r.stageId])) : suggested());
  const stages = sortedStages(p);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    updateProject(p.id, { house: HOUSE_PARTS.flatMap((id) => (links[id] ? [{ id, stageId: links[id]! }] : [])) });
    onClose();
  }

  return (
    <Modal title={t('proj.house.dialog')} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.house.dialogText')}</p>
        <div className="space-y-2">
          {HOUSE_PARTS.map((id) => (
            <label key={id} className="grid grid-cols-1 sm:grid-cols-[10rem_1fr] sm:items-center gap-x-3 gap-y-1">
              <span className="text-sm text-slate-700 dark:text-slate-200">{partName(id)}</span>
              <select className={`${input} min-w-0`} value={links[id] ?? ''} onChange={(e) => setLinks({ ...links, [id]: e.target.value || undefined })}>
                <option value="">{t('proj.house.notIncluded')}</option>
                {stages.map((s) => <option key={s.id} value={s.id}>{s.name} ({rangeLabel(s.start, s.end)})</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={ghostBtn} onClick={() => setLinks(suggested())}>{t('proj.house.suggest')}</button>
          {p.house && <button type="button" className={ghostBtn} onClick={() => { updateProject(p.id, { house: undefined }); onClose(); }}>{t('proj.house.remove')}</button>}
        </div>
        <FormButtons onCancel={onClose} />
      </form>
    </Modal>
  );
}
