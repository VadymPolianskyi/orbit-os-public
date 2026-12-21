import { useState } from 'react';
import type { Vehicle } from '../../types';
import { Modal } from '../shared/Modal';
import { useVehicleStore } from '../../store/vehicleStore';
import { getTodayISO } from '../../utils/dateUtils';
import { field, label, btnCancel, btnPrimary } from './styles';
import { fmtKm } from './format';
import { t } from '../../i18n';

export function OdometerModal({ vehicle, currentKm, estimatedKm, onClose }: { vehicle: Vehicle; currentKm: number; estimatedKm: number | null; onClose: () => void }) {
  const [km, setKm] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const value = Number(km.replace(/\D/g, ''));
  const valid = value >= currentKm && !!date;

  return (
    <Modal title={t('garage.odo.title', { name: vehicle.name })} onClose={onClose} size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          useVehicleStore.getState().addOdometerReading(vehicle.id, date, value);
          onClose();
        }}
        className="space-y-4"
      >
        <div>
          <label className={label}>{t('garage.odo.now')}</label>
          <input autoFocus inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/[^\d.]/g, ''))} placeholder={estimatedKm ? String(estimatedKm) : ''} className={`${field} text-lg font-mono`} />
          <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
            {t('garage.odo.last', { km: fmtKm(currentKm) })}
            {estimatedKm ? ` · ${t('garage.odo.estimated', { km: fmtKm(estimatedKm) })}` : ''}
          </p>
          {km && !valid && <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{t('garage.odo.tooLow')}</p>}
        </div>
        <div>
          <label className={label}>{t('savings.date')}</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={btnCancel}>
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!valid} className={btnPrimary}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
