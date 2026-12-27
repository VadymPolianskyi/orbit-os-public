import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronRight, CircleDollarSign, HandCoins, ListTodo, Map as MapIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { ContentSections } from '../components/projects/ContentSections';
import { SourceForm } from '../components/projects/CostForms';
import { HouseCard } from '../components/projects/HouseCard';
import { ProjectForm } from '../components/projects/ProjectForm';
import { RoadmapPath, RoadmapTimeline } from '../components/projects/Roadmap';
import { StageForm } from '../components/projects/StageForm';
import { AddButton, Card, Stat } from '../components/projects/ui';
import { brl0, currentYm, ghostBtn, iconBtn, ymLabel } from '../components/projects/kit';
import { coverFile, moneyBySource, nextSteps, projectMoney, projectProgress, type NextStep } from '../selectors/projectSelectors';
import { useProjectStore } from '../store/projectStore';
import { fileUrl, trashFiles } from '../utils/projectFiles';
import { getTodayISO } from '../utils/dateUtils';
import type { Project, ProjectSource } from '../types/projects';
import { t, locale } from '../i18n';

const STEPS_SHOWN = 6;
/** The six totals share one row: without cents, or they are cut. */
const whole = (centavos: number) => brl0(Math.round(centavos / 100) * 100);

export function ProjectDetail() {
  const { projectId } = useParams();
  const project = useProjectStore((s) => s.projects.find((p) => p.id === projectId));
  // Deleted here or by the other person, or an old saved path.
  if (!project) return <Navigate to="/projects" replace />;
  return <Detail project={project} />;
}

function Detail({ project: p }: { project: Project }) {
  const { updateProject, deleteProject } = useProjectStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [addingStage, setAddingStage] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const now = currentYm();
  const m = projectMoney(p);
  const pct = Math.round(projectProgress(p) * 100);
  const cover = coverFile(p);
  const over = m.left !== undefined && m.left < 0;

  return (
    <div className="space-y-4">
      <div>
        <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:underline mb-2"><ArrowLeft size={14} />{t('proj.title')}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {cover
              ? <img src={fileUrl(cover.id)} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0" />
              : <span className="w-14 h-14 rounded-xl flex items-center justify-center text-2xl shrink-0" style={{ backgroundColor: `${p.color}26` }}>{p.icon}</span>}
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 break-words">{p.name}</h1>
              {p.description && <p className="text-sm text-slate-500 dark:text-slate-400 whitespace-pre-wrap break-words">{p.description}</p>}
            </div>
          </div>
          <div className="flex gap-1">
            <button className={ghostBtn} onClick={() => setEditing(true)}><Pencil size={14} />{t('common.edit')}</button>
            <button className={iconBtn} title={p.archived ? t('proj.unarchive') : t('proj.archive')} aria-label={p.archived ? t('proj.unarchive') : t('proj.archive')} onClick={() => updateProject(p.id, { archived: !p.archived || undefined })}>{p.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}</button>
            <button className={iconBtn} title={t('proj.delete')} aria-label={t('proj.delete')} onClick={() => setConfirm(true)}><Trash2 size={16} /></button>
          </div>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <Stat label={t('proj.progress')} value={`${pct}%`} />
          <Stat label={t('proj.paid')} value={whole(m.paid)} tone="text-emerald-600 dark:text-emerald-400" />
          <Stat label={t('proj.toPay')} value={whole(m.remaining)} />
          <Stat label={t('proj.reserve', { pct: p.reservePct ?? 0 })} value={whole(m.reserve)} />
          <Stat label={t('proj.total')} value={whole(m.total)} />
          {p.budget
            ? <Stat label={over ? t('proj.overBudget') : t('proj.leftOf', { amount: brl0(p.budget) })} value={whole(Math.abs(m.left!))} tone={over ? 'text-red-600 dark:text-red-400' : ''} />
            : <Stat label={t('proj.budgetMax')} value="–" />}
        </div>
        <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">{t('proj.separate')}</p>
      </Card>

      <HouseCard project={p} now={now} />

      <Card title={t('proj.roadmap')} icon={<MapIcon size={16} />} action={<AddButton onClick={() => setAddingStage(true)}><Plus size={13} />{t('proj.stage.new')}</AddButton>}>
        {p.stages.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.stage.empty')}</p> : (
          <>
            <div className="hidden md:block"><RoadmapTimeline project={p} now={now} /></div>
            <div className="md:hidden"><RoadmapPath project={p} now={now} /></div>
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <NextStepsCard project={p} />
        <SourcesCard project={p} />
      </div>
      <h2 className="pt-2 text-base font-semibold text-slate-700 dark:text-slate-200">{t('proj.wholePlan')}</h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <ContentSections projectId={p.id} content={p} coverFileId={p.coverFileId} />
      </div>

      {editing && <ProjectForm project={p} onClose={() => setEditing(false)} />}
      {addingStage && <StageForm projectId={p.id} onClose={() => setAddingStage(false)} />}
      {confirm && <ConfirmDialog title={t('proj.delete')} message={t('proj.deleteMsg', { name: p.name, count: p.stages.length })} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setConfirm(false)} onConfirm={() => {
          trashFiles([...p.files, ...p.stages.flatMap((s) => s.files)].map((f) => f.id));
          deleteProject(p.id);
          navigate('/projects', { replace: true });
        }} />}
    </div>
  );
}

function NextStepsCard({ project: p }: { project: Project }) {
  const editContent = useProjectStore((s) => s.editContent);
  const [all, setAll] = useState(false);
  const steps = nextSteps(p, getTodayISO());
  const stageName = (id?: string) => p.stages.find((s) => s.id === id)?.name;
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const tick = (n: Extract<NextStep, { kind: 'task' }>) =>
    editContent(p.id, n.stageId, (c) => ({ lists: c.lists.map((l) => (l.id === n.listId ? { ...l, items: l.items.map((i) => (i.id === n.itemId ? { ...i, done: true } : i)) } : l)) }));

  return (
    <Card title={t('proj.next')} icon={<ListTodo size={16} />}>
      {steps.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.next.empty')}</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {(all ? steps : steps.slice(0, STEPS_SHOWN)).map((n) => {
          const when = n.kind === 'task' ? (n.due ? day(n.due) : '') : n.month ? ymLabel(n.month) : '';
          return (
            <li key={n.key} className="flex items-center gap-3 py-2">
              {n.kind === 'task'
                ? <button role="checkbox" aria-checked={false} aria-label={n.text} onClick={() => tick(n)} className="w-5 h-5 shrink-0 rounded-md border-2 border-slate-300 dark:border-slate-600 hover:border-emerald-500 flex items-center justify-center text-transparent hover:text-emerald-500"><Check size={12} strokeWidth={3} /></button>
                : <span className="w-5 shrink-0 text-slate-400 dark:text-slate-500">{n.kind === 'cost' ? <CircleDollarSign size={18} /> : <ChevronRight size={18} />}</span>}
              <div className="flex-1 min-w-0">
                <div className="text-sm text-slate-800 dark:text-slate-100 break-words">
                  {n.kind === 'cost' ? t('proj.next.pay', { name: n.text, amount: brl0(n.amount) }) : n.kind === 'start' ? t('proj.next.start', { name: n.text }) : n.text}
                </div>
                {n.kind !== 'start' && n.stageId && <Link to={`/projects/${p.id}/stage/${n.stageId}`} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">{stageName(n.stageId)}</Link>}
              </div>
              {when && <span className={`text-xs whitespace-nowrap ${n.late ? 'text-red-600 dark:text-red-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>{when}</span>}
            </li>
          );
        })}
      </ul>
      {steps.length > STEPS_SHOWN && <button className="mt-2 text-xs text-blue-600 dark:text-blue-400 hover:underline" onClick={() => setAll(!all)}>{all ? t('proj.next.less') : t('proj.next.more', { count: steps.length - STEPS_SHOWN })}</button>}
    </Card>
  );
}

function SourcesCard({ project: p }: { project: Project }) {
  const deleteSource = useProjectStore((s) => s.deleteSource);
  const [form, setForm] = useState<ProjectSource | 'new' | null>(null);
  const [gone, setGone] = useState<ProjectSource | null>(null);
  const use = moneyBySource(p);
  const none = use.get(null);
  return (
    <Card title={t('proj.sources')} icon={<HandCoins size={16} />} action={<AddButton onClick={() => setForm('new')}><Plus size={13} />{t('proj.source.new')}</AddButton>}>
      {p.sources.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t('proj.source.empty')}</p>}
      <ul className="space-y-3">
        {p.sources.map((s) => {
          const u = use.get(s.id) ?? { used: 0, needed: 0 };
          const short = s.amount !== undefined ? u.needed - s.amount : 0;
          const base = Math.max(1, s.amount ?? u.needed, u.needed);
          return (
            <li key={s.id}>
              <div className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-sm font-medium text-slate-800 dark:text-slate-100 truncate" title={s.note}>{s.name}</span>
                <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">{s.amount !== undefined ? t('proj.source.needsOf', { needed: brl0(u.needed), amount: brl0(s.amount) }) : t('proj.source.needs', { needed: brl0(u.needed) })}</span>
                <button className={iconBtn} aria-label={`${t('common.edit')}: ${s.name}`} onClick={() => setForm(s)}><Pencil size={13} /></button>
                <button className={iconBtn} aria-label={`${t('common.delete')}: ${s.name}`} onClick={() => setGone(s)}><Trash2 size={13} /></button>
              </div>
              <div className="flex h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1">
                <div className="bg-emerald-500" style={{ width: `${(u.used / base) * 100}%` }} />
                <div className="bg-amber-400 dark:bg-amber-500 bg-stripes" style={{ width: `${((u.needed - u.used) / base) * 100}%` }} />
              </div>
              {short > 0 && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{t('proj.source.short', { amount: brl0(short) })}</p>}
            </li>
          );
        })}
      </ul>
      {none && none.needed > 0 && <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">{t('proj.source.unset', { amount: brl0(none.needed) })}</p>}
      {form && <SourceForm projectId={p.id} source={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {gone && <ConfirmDialog title={t('proj.source.delete')} message={t('proj.source.deleteMsg', { name: gone.name })} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setGone(null)} onConfirm={() => { deleteSource(p.id, gone.id); setGone(null); }} />}
    </Card>
  );
}
