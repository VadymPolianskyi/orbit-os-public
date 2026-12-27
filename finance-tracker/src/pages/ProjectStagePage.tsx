import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleDollarSign, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ContentSections } from '../components/projects/ContentSections';
import { CostForm, PaymentForm } from '../components/projects/CostForms';
import { StageForm } from '../components/projects/StageForm';
import { AddButton, Card, Stat, TimingChip } from '../components/projects/ui';
import { brl0, currentYm, ghostBtn, iconBtn, linkBtn, rangeLabel, ymLabel } from '../components/projects/kit';
import { costMoney, sortedStages, stageTiming, sumMoney } from '../selectors/projectSelectors';
import { useProjectStore } from '../store/projectStore';
import { trashFiles } from '../utils/projectFiles';
import type { Project, ProjectCost, ProjectPayment, ProjectStage, StageStatus } from '../types/projects';
import { t, locale, type TKey } from '../i18n';

const STATUSES: { id: StageStatus; label: TKey }[] = [
  { id: 'planned', label: 'proj.timing.planned' },
  { id: 'doing', label: 'proj.timing.doing' },
  { id: 'done', label: 'proj.timing.done' },
];

export function ProjectStagePage() {
  const { projectId, stageId } = useParams();
  const project = useProjectStore((s) => s.projects.find((p) => p.id === projectId));
  const stage = project?.stages.find((s) => s.id === stageId);
  if (!project || !stage) return <Navigate to={project ? `/projects/${project.id}` : '/projects'} replace />;
  // Keyed: open forms and half-typed text belong to one stage.
  return <Detail key={stage.id} project={project} stage={stage} />;
}

function Detail({ project: p, stage: s }: { project: Project; stage: ProjectStage }) {
  const { updateStage, deleteStage, updateProject } = useProjectStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const m = sumMoney(s.costs);
  const stages = sortedStages(p);
  const i = stages.findIndex((x) => x.id === s.id);
  const [prev, next] = [stages[i - 1], stages[i + 1]];

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/projects/${p.id}`} className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:underline mb-2"><ArrowLeft size={14} />{p.icon} {p.name}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 break-words min-w-0">{s.name}</h1>
              <TimingChip timing={stageTiming(s, currentYm())} />
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">{rangeLabel(s.start, s.end)}</p>
          </div>
          <div className="flex gap-1">
            <button className={ghostBtn} onClick={() => setEditing(true)}><Pencil size={14} />{t('common.edit')}</button>
            <button className={iconBtn} aria-label={t('proj.stage.delete')} title={t('proj.stage.delete')} onClick={() => setConfirm(true)}><Trash2 size={16} /></button>
          </div>
        </div>
        {s.description && <p className="mt-2 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">{s.description}</p>}
        <div role="group" aria-label={t('proj.status')} className="inline-flex mt-3 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {STATUSES.map((x) => (
            <button key={x.id} aria-pressed={s.status === x.id} onClick={() => updateStage(p.id, s.id, { status: x.id })}
              className={`px-3 py-1.5 rounded-lg text-sm ${s.status === x.id ? 'bg-white dark:bg-slate-600 shadow-sm font-medium text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>{t(x.label)}</button>
          ))}
        </div>
      </div>

      <Costs project={p} stage={s} money={m} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <ContentSections projectId={p.id} stageId={s.id} content={s} coverFileId={p.coverFileId} />
      </div>

      <nav className="flex justify-between gap-3 pt-2" aria-label={t('proj.roadmap')}>
        {prev ? <Link to={`/projects/${p.id}/stage/${prev.id}`} className={`${ghostBtn} min-w-0`}><ArrowLeft size={14} className="shrink-0" /><span className="truncate">{prev.name}</span></Link> : <span />}
        {next && <Link to={`/projects/${p.id}/stage/${next.id}`} className={`${ghostBtn} min-w-0`}><span className="truncate">{next.name}</span><ArrowRight size={14} className="shrink-0" /></Link>}
      </nav>

      {editing && <StageForm projectId={p.id} stage={s} onClose={() => setEditing(false)} />}
      {confirm && <ConfirmDialog title={t('proj.stage.delete')} message={t('proj.stage.deleteMsg', { name: s.name })} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setConfirm(false)} onConfirm={() => {
          if (s.files.some((f) => f.id === p.coverFileId)) updateProject(p.id, { coverFileId: undefined });
          trashFiles(s.files.map((f) => f.id));
          deleteStage(p.id, s.id);
          navigate(`/projects/${p.id}`, { replace: true });
        }} />}
    </div>
  );
}

function Costs({ project: p, stage: s, money: m }: { project: Project; stage: ProjectStage; money: ReturnType<typeof sumMoney> }) {
  const { saveCost, deleteCost } = useProjectStore();
  const [form, setForm] = useState<ProjectCost | 'new' | null>(null);
  const [pay, setPay] = useState<{ cost: ProjectCost; payment?: ProjectPayment } | null>(null);
  const [gone, setGone] = useState<ProjectCost | null>(null);
  const sourceName = (id?: string) => p.sources.find((x) => x.id === id)?.name;
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <Card title={t('proj.costs')} icon={<CircleDollarSign size={16} />} action={<AddButton onClick={() => setForm('new')}><Plus size={13} />{t('proj.cost.new')}</AddButton>}>
      {s.costs.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.cost.empty')}</p> : (
        <div className="grid grid-cols-3 gap-3 mb-3 max-w-xl">
          <Stat label={t('proj.estimated')} value={brl0(m.estimate)} />
          <Stat label={t('proj.paid')} value={brl0(m.paid)} tone="text-emerald-600 dark:text-emerald-400" />
          <Stat label={t('proj.toPay')} value={brl0(m.remaining)} />
        </div>
      )}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {s.costs.map((c) => {
          const cm = costMoney(c);
          const over = cm.paid - c.estimate;
          const details = [c.month && ymLabel(c.month), c.place, sourceName(c.sourceId) && t('proj.cost.fromSource', { name: sourceName(c.sourceId)! })].filter(Boolean);
          return (
            <li key={c.id} className="py-3">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <div className="flex-1 min-w-40">
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100 break-words flex items-center gap-1.5">
                    {c.name}{cm.remaining === 0 && cm.paid > 0 && <CheckCircle2 size={14} className="text-emerald-500 shrink-0" aria-label={t('proj.paid')} />}
                  </div>
                  {details.length > 0 && <div className="text-xs text-slate-500 dark:text-slate-400 break-words">{details.join(' · ')}</div>}
                  {c.note && <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap break-words">{c.note}</div>}
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{brl0(c.estimate)}</div>
                  {cm.paid > 0 && <div className="text-xs text-emerald-600 dark:text-emerald-400">{t('proj.paidAmount', { amount: brl0(cm.paid) })}</div>}
                  {over > 0 && <div className="text-xs text-red-600 dark:text-red-400">{t('proj.cost.over', { amount: brl0(over) })}</div>}
                </div>
                <div className="flex items-center gap-1">
                  <button className={`${linkBtn} px-2`} onClick={() => setPay({ cost: c })}>{t('proj.pay.log')}</button>
                  <button className={iconBtn} aria-label={`${t('common.edit')}: ${c.name}`} onClick={() => setForm(c)}><Pencil size={13} /></button>
                  <button className={iconBtn} aria-label={`${t('common.delete')}: ${c.name}`} onClick={() => setGone(c)}><Trash2 size={13} /></button>
                </div>
              </div>
              {c.payments.length > 0 && (
                <ul className="mt-2 pl-3 border-l-2 border-slate-100 dark:border-slate-800 space-y-1">
                  {[...c.payments].sort((a, b) => a.date.localeCompare(b.date)).map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>{day(x.date)}</span>
                      <span className="font-medium tabular-nums">{brl0(x.amount)}</span>
                      <span className="text-slate-500 dark:text-slate-400 break-words">{[sourceName(x.sourceId), x.note].filter(Boolean).join(' · ')}</span>
                      <button className={iconBtn} aria-label={t('proj.pay.edit')} onClick={() => setPay({ cost: c, payment: x })}><Pencil size={12} /></button>
                      <button className={iconBtn} aria-label={t('proj.pay.delete')} onClick={() => saveCost(p.id, s.id, { ...c, settled: undefined, payments: c.payments.filter((y) => y.id !== x.id) })}><Trash2 size={12} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {form && <CostForm project={p} stageId={s.id} cost={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {pay && <PaymentForm project={p} stageId={s.id} cost={pay.cost} payment={pay.payment} onClose={() => setPay(null)} />}
      {gone && <ConfirmDialog title={t('proj.cost.delete')} message={gone.payments.length ? t('proj.cost.deletePaid', { name: gone.name, amount: brl0(costMoney(gone).paid) }) : gone.name} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setGone(null)} onConfirm={() => { deleteCost(p.id, s.id, gone.id); setGone(null); }} />}
    </Card>
  );
}
