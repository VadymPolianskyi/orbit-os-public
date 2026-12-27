import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { Field, FormButtons, YmPicker } from './ui';
import { currentYm, houseStages, input } from './kit';
import { suggestHouse } from '../../selectors/houseSelectors';
import { useProjectStore } from '../../store/projectStore';
import { getTodayISO } from '../../utils/dateUtils';
import type { Project, Ym } from '../../types/projects';
import { t } from '../../i18n';

const COLORS = ['#2563eb', '#0d9488', '#d97706', '#db2777', '#7c3aed', '#475569'];
const ICONS = ['🏠', '🔨', '✈️', '🚗', '💍', '🎓', '🌳', '⭐'];

export function ProjectForm({ project, onClose, onCreated }: { project?: Project; onClose: () => void; onCreated?: (id: string) => void }) {
  const { addProject, updateProject, addStage } = useProjectStore();
  const [name, setName] = useState(project?.name ?? '');
  const [icon, setIcon] = useState(project?.icon ?? ICONS[0]);
  const [color, setColor] = useState(project?.color ?? COLORS[0]);
  const [description, setDescription] = useState(project?.description ?? '');
  const [budget, setBudget] = useState(project?.budget ?? 0);
  const [reserve, setReserve] = useState(String(project?.reservePct ?? 10));
  const [template, setTemplate] = useState<'blank' | 'house'>('blank');
  const [start, setStart] = useState<Ym>(currentYm());

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const pct = Math.min(100, Math.max(0, Number(reserve.replace(',', '.')) || 0));
    const fields = {
      name: name.trim(), icon, color,
      description: description.trim() || undefined,
      budget: budget || undefined,
      reservePct: pct || undefined,
    };
    if (project) updateProject(project.id, fields);
    else {
      const id = addProject({ ...fields, createdAt: getTodayISO() });
      if (template === 'house') {
        houseStages(start).forEach((s) => addStage(id, s));
        const created = useProjectStore.getState().projects.find((p) => p.id === id)!;
        updateProject(id, { house: suggestHouse(created) });
      }
      onCreated?.(id);
    }
    onClose();
  }

  return (
    <Modal title={project ? t('proj.edit') : t('proj.new')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('proj.name')}>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('proj.namePh')} autoFocus required />
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <div role="group" aria-label={t('proj.icon')} className="flex flex-wrap gap-1">
            {ICONS.map((i) => (
              <button key={i} type="button" aria-pressed={icon === i} onClick={() => setIcon(i)}
                className={`w-9 h-9 rounded-lg text-lg ${icon === i ? 'bg-blue-50 dark:bg-blue-400/20 ring-2 ring-blue-500' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{i}</button>
            ))}
          </div>
          <div role="group" aria-label={t('proj.color')} className="flex items-center gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} style={{ backgroundColor: c }}
                className={`w-7 h-7 rounded-full ${color === c ? 'ring-2 ring-offset-2 ring-blue-500 dark:ring-offset-slate-900' : ''}`} />
            ))}
          </div>
        </div>
        <Field label={t('proj.description')}>
          <textarea className={input} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('proj.budgetMax')}><AmountInput value={budget} onChange={setBudget} className="w-full" /></Field>
          <Field label={t('proj.reservePct')}><input className={input} inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} /></Field>
        </div>
        {!project && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t('proj.startWith')}>
              <select className={input} value={template} onChange={(e) => setTemplate(e.target.value as typeof template)}>
                <option value="blank">{t('proj.tplBlank')}</option>
                <option value="house">{t('proj.tplHouse')}</option>
              </select>
            </Field>
            {template === 'house' && <YmPicker label={t('proj.start')} value={start} onChange={(v) => v && setStart(v)} />}
          </div>
        )}
        <FormButtons onCancel={onClose} disabled={!name.trim()} />
      </form>
    </Modal>
  );
}
