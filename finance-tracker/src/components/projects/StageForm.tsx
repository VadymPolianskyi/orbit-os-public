import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { Field, FormButtons, YmPicker } from './ui';
import { input } from './kit';
import { useProjectStore } from '../../store/projectStore';
import type { ProjectStage, StageStatus } from '../../types/projects';
import { t } from '../../i18n';

export function StageForm({ projectId, stage, onClose }: { projectId: string; stage?: ProjectStage; onClose: () => void }) {
  const { addStage, updateStage } = useProjectStore();
  const [name, setName] = useState(stage?.name ?? '');
  const [start, setStart] = useState(stage?.start);
  const [end, setEnd] = useState(stage?.end);
  const [status, setStatus] = useState<StageStatus>(stage?.status ?? 'planned');
  const [description, setDescription] = useState(stage?.description ?? '');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const fields = { name: name.trim(), start, end, status, description: description.trim() || undefined };
    if (stage) updateStage(projectId, stage.id, fields);
    else addStage(projectId, fields);
    onClose();
  }

  return (
    <Modal title={stage ? t('proj.stage.edit') : t('proj.stage.new')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('proj.name')}>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('proj.stage.namePh')} autoFocus required />
        </Field>
        {/* Start and end go together: setting one fills or pushes the other. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <YmPicker label={t('proj.start')} optional value={start} onChange={(v) => {
            setStart(v);
            if (!v) setEnd(undefined);
            else if (!end || end < v) setEnd(v);
          }} />
          <YmPicker label={t('proj.end')} optional value={end} onChange={(v) => {
            setEnd(v);
            if (!v) setStart(undefined);
            else if (!start || start > v) setStart(v);
          }} />
        </div>
        <Field label={t('proj.status')}>
          <select className={input} value={status} onChange={(e) => setStatus(e.target.value as StageStatus)}>
            <option value="planned">{t('proj.timing.planned')}</option>
            <option value="doing">{t('proj.timing.doing')}</option>
            <option value="done">{t('proj.timing.done')}</option>
          </select>
        </Field>
        <Field label={t('proj.description')}>
          <textarea className={input} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <FormButtons onCancel={onClose} disabled={!name.trim()} />
      </form>
    </Modal>
  );
}
