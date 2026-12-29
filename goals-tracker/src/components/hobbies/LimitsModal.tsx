import { useState } from 'react';
import { Modal } from '../shared/Modal';
import { useHobbyStore } from '../../store/hobbyStore';
import { INPUT, LABEL, PRIMARY } from './ui';
import { positive } from '../../utils/hobbyForm';
import { t } from '../../i18n';

export function LimitsModal({ onClose }: { onClose: () => void }) {
  const limits = useHobbyStore((s) => s.limits);
  const setLimits = useHobbyStore((s) => s.setLimits);
  const [hours, setHours] = useState(limits.weeklyHours?.toString() ?? '');
  const [budget, setBudget] = useState(limits.monthlyBudget?.toString() ?? '');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setLimits({ weeklyHours: positive(hours), monthlyBudget: positive(budget) });
    onClose();
  }

  return (
    <Modal title={t('hobbies.limits.title')} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className={LABEL}>{t('hobbies.limits.hours')}</span>
          <input autoFocus type="number" inputMode="decimal" min="0" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} className={INPUT} />
        </label>
        <label className="block">
          <span className={LABEL}>{t('hobbies.limits.budget')}</span>
          <input type="number" inputMode="decimal" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} className={INPUT} />
        </label>
        <p className="text-xs text-slate-500 dark:text-slate-450">{t('hobbies.limits.hint')}</p>
        <button type="submit" className={`${PRIMARY} w-full py-2.5`}>{t('common.save')}</button>
      </form>
    </Modal>
  );
}
