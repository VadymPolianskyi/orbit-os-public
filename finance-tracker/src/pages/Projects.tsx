import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { EmptyState } from '../components/shared/EmptyState';
import { ProjectForm } from '../components/projects/ProjectForm';
import { brl0, currentYm, primaryBtn, rangeLabel } from '../components/projects/kit';
import { coverFile, projectMoney, projectProgress, sortedStages, stageTiming } from '../selectors/projectSelectors';
import { useProjectStore } from '../store/projectStore';
import { fileUrl } from '../utils/projectFiles';
import type { Project } from '../types/projects';
import { t } from '../i18n';

/** Grandes planos: every big plan as a card. Their money never enters the budget. */
export function Projects() {
  const projects = useProjectStore((s) => s.projects);
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const navigate = useNavigate();
  const active = projects.filter((p) => !p.archived);
  const archived = projects.filter((p) => p.archived);
  const newButton = <button className={primaryBtn} onClick={() => setAdding(true)}><Plus size={15} />{t('proj.new')}</button>;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('proj.title')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('proj.subtitle')}</p>
        </div>
        {projects.length > 0 && newButton}
      </div>
      {projects.length === 0 && <EmptyState icon="🏠" title={t('proj.none')} description={t('proj.noneDesc')} action={newButton} />}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{active.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
      {archived.length > 0 && (
        <div className="mt-8">
          <button className="text-sm text-slate-500 dark:text-slate-400 hover:underline" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
            {t('proj.archivedCount', { count: archived.length })}
          </button>
          {showArchived && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mt-3 opacity-75">{archived.map((p) => <ProjectCard key={p.id} project={p} />)}</div>}
        </div>
      )}
      {adding && <ProjectForm onClose={() => setAdding(false)} onCreated={(id) => navigate(`/projects/${id}`)} />}
    </div>
  );
}

function ProjectCard({ project: p }: { project: Project }) {
  const now = currentYm();
  const m = projectMoney(p);
  const cover = coverFile(p);
  const stages = sortedStages(p);
  const dated = stages.filter((s) => s.start && s.end);
  const end = dated.map((s) => s.end!).sort().at(-1);
  const current = stages.find((s) => ['doing', 'late', 'startLate'].includes(stageTiming(s, now))) ?? stages.find((s) => s.status !== 'done');
  const pct = Math.round(projectProgress(p) * 100);
  return (
    <Link to={`/projects/${p.id}`} className="block bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden hover:shadow-md dark:hover:border-slate-600 transition">
      {cover
        ? <img src={fileUrl(cover.id)} alt="" loading="lazy" className="w-full h-36 object-cover" />
        : <div className="h-20 flex items-center justify-center text-4xl" style={{ backgroundColor: `${p.color}26` }}>{p.icon}</div>}
      <div className="p-4">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100 break-words">{cover && p.icon ? `${p.icon} ` : ''}{p.name}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rangeLabel(dated[0]?.start, end)}</p>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-3"><div className="h-full" style={{ width: `${pct}%`, backgroundColor: p.color }} /></div>
        <div className="flex justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 mt-1.5 tabular-nums">
          <span>{t('proj.pctDone', { pct })}</span>
          {m.total > 0 && <span>{t('proj.paidOf', { paid: brl0(m.paid), total: brl0(m.total) })}</span>}
        </div>
        {current && <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 truncate">{t('proj.nowAt', { name: current.name })}</p>}
      </div>
    </Link>
  );
}
