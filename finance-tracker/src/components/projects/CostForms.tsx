import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { Field, FormButtons, YmPicker } from './ui';
import { input } from './kit';
import { useProjectStore } from '../../store/projectStore';
import { nanoid } from '../../store/nanoid';
import { costMoney } from '../../selectors/projectSelectors';
import { getTodayISO } from '../../utils/dateUtils';
import type { Project, ProjectCost, ProjectPayment, ProjectSource } from '../../types/projects';
import { t } from '../../i18n';

function SourceSelect({ project, value, onChange }: { project: Project; value?: string; onChange: (id?: string) => void }) {
  return (
    <select className={input} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{t('proj.source.none')}</option>
      {project.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

export function CostForm({ project, stageId, cost, onClose }: { project: Project; stageId: string; cost?: ProjectCost; onClose: () => void }) {
  const { saveCost, saveSource } = useProjectStore();
  const [c, setC] = useState<Omit<ProjectCost, 'id'> & { id?: string }>(cost ?? { name: '', estimate: 0, payments: [] });
  const [newSource, setNewSource] = useState('');
  const set = (patch: Partial<ProjectCost>) => setC((x) => ({ ...x, ...patch }));
  const places = [...new Set(project.stages.flatMap((s) => s.costs.map((x) => x.place)).filter((x): x is string => !!x))];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!c.name.trim()) return;
    let sourceId = c.sourceId;
    if (newSource.trim()) {
      sourceId = nanoid();
      saveSource(project.id, { id: sourceId, name: newSource.trim() });
    }
    saveCost(project.id, stageId, { ...c, sourceId, name: c.name.trim(), place: c.place?.trim() || undefined, note: c.note?.trim() || undefined });
    onClose();
  }

  return (
    <Modal title={cost ? t('proj.cost.edit') : t('proj.cost.new')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('proj.cost.what')}>
          <input className={input} value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('proj.cost.whatPh')} autoFocus required />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('proj.cost.estimate')}><AmountInput value={c.estimate} onChange={(estimate) => set({ estimate })} className="w-full" /></Field>
          <YmPicker label={t('proj.cost.when')} optional value={c.month} onChange={(month) => set({ month })} />
        </div>
        <Field label={t('proj.cost.where')}>
          <input className={input} list="proj-places" value={c.place ?? ''} onChange={(e) => set({ place: e.target.value })} placeholder={t('proj.cost.wherePh')} />
          <datalist id="proj-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('proj.cost.from')}><SourceSelect project={project} value={c.sourceId} onChange={(sourceId) => set({ sourceId })} /></Field>
          <Field label={t('proj.cost.newSource')}>
            <input className={input} value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder={t('proj.source.namePh')} />
          </Field>
        </div>
        <Field label={t('proj.note')}>
          <textarea className={input} rows={2} value={c.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <FormButtons onCancel={onClose} disabled={!c.name.trim()} />
      </form>
    </Modal>
  );
}

export function PaymentForm({ project, stageId, cost, payment, onClose }: { project: Project; stageId: string; cost: ProjectCost; payment?: ProjectPayment; onClose: () => void }) {
  const saveCost = useProjectStore((s) => s.saveCost);
  const [amount, setAmount] = useState(payment?.amount ?? costMoney(cost).remaining);
  const [date, setDate] = useState(payment?.date ?? getTodayISO());
  const [sourceId, setSourceId] = useState(payment ? payment.sourceId : cost.sourceId);
  const [note, setNote] = useState(payment?.note ?? '');
  const [settled, setSettled] = useState(!!cost.settled);

  const others = cost.payments.filter((x) => x.id !== payment?.id);
  const short = cost.estimate - others.reduce((s, x) => s + x.amount, 0) - amount;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0 || !date) return;
    const row = { id: payment?.id ?? nanoid(), date, amount, sourceId, note: note.trim() || undefined };
    saveCost(project.id, stageId, {
      ...cost,
      payments: payment ? cost.payments.map((x) => (x.id === payment.id ? row : x)) : [...cost.payments, row],
      settled: (short > 0 && settled) || undefined,
    });
    onClose();
  }

  return (
    <Modal title={t('proj.pay.title', { name: cost.name })} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('proj.pay.hint')}</p>
        <Field label={t('proj.pay.amount')}><AmountInput value={amount} onChange={setAmount} className="w-full" autoFocus /></Field>
        <Field label={t('proj.pay.date')}><input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label={t('proj.cost.from')}><SourceSelect project={project} value={sourceId} onChange={setSourceId} /></Field>
        <Field label={t('proj.note')}><input className={input} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {short > 0 && (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input type="checkbox" checked={settled} onChange={(e) => setSettled(e.target.checked)} /> {t('proj.pay.last')}
          </label>
        )}
        <FormButtons onCancel={onClose} disabled={amount <= 0 || !date} />
      </form>
    </Modal>
  );
}

export function SourceForm({ projectId, source, onClose }: { projectId: string; source?: ProjectSource; onClose: () => void }) {
  const saveSource = useProjectStore((s) => s.saveSource);
  const [name, setName] = useState(source?.name ?? '');
  const [amount, setAmount] = useState(source?.amount ?? 0);
  const [note, setNote] = useState(source?.note ?? '');
  return (
    <Modal title={source ? t('proj.source.edit') : t('proj.source.new')} onClose={onClose} size="sm">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        saveSource(projectId, { id: source?.id, name: name.trim(), amount: amount || undefined, note: note.trim() || undefined });
        onClose();
      }}>
        <Field label={t('proj.name')}><input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('proj.source.namePh')} autoFocus required /></Field>
        <Field label={t('proj.source.amount')}><AmountInput value={amount} onChange={setAmount} className="w-full" /></Field>
        <Field label={t('proj.note')}><input className={input} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <FormButtons onCancel={onClose} disabled={!name.trim()} />
      </form>
    </Modal>
  );
}
