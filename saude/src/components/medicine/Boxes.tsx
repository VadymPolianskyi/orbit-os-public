import { useState } from 'react';
import { MapPin, PackageOpen, Trash2, CheckCheck, Plus, Hash } from 'lucide-react';
import type { Medicine, Package } from '../../types';
import { useT } from '../../i18n';
import { useCabinet } from '../../store/cabinetStore';
import { toast, toastError } from '../../store/toastStore';
import { formatExpiry, livePackages, packageStatus } from '../../utils/expiry';
import { formatDay, toDay } from '../../utils/dates';
import { Chip } from '../shared/ui';
import { Sheet } from '../shared/Sheet';
import { btnPrimary, btnGhost } from '../shared/styles';
import { BoxFields } from './BoxFields';
import { boxToPayload, boxValid, emptyBox } from './boxDraft';

export function BoxActions({ pkg }: { pkg: Package }) {
  const { t } = useT();
  const mutate = useCabinet((s) => s.mutate);
  const archive = (archived: 'used-up' | 'discarded') =>
    mutate('PATCH', `/packages/${pkg.id}`, { archived })
      .then(() => toast(t(archived === 'used-up' ? 'exp.usedUp' : 'exp.discard'), { action: { label: t('det.undo'), run: () => void mutate('PATCH', `/packages/${pkg.id}`, { archived: null }).catch(toastError) } }))
      .catch(toastError);
  return (
    <div className="flex gap-1">
      {!pkg.openedAt && (
        <button className={btnGhost} title={t('add.opened')} onClick={() => mutate('PATCH', `/packages/${pkg.id}`, { openedAt: toDay(new Date()) }).catch(toastError)}>
          <PackageOpen size={15} />
        </button>
      )}
      <button className={btnGhost} title={t('exp.usedUp')} onClick={() => archive('used-up')}>
        <CheckCheck size={15} />
      </button>
      <button className={`${btnGhost} hover:!text-red-600`} title={t('exp.discard')} onClick={() => archive('discarded')}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

export function AddBoxSheet({ med, open, onClose }: { med: Medicine; open: boolean; onClose: () => void }) {
  const { t } = useT();
  const mutate = useCabinet((s) => s.mutate);
  const [box, setBox] = useState(emptyBox);
  const save = () =>
    mutate('POST', '/packages', { medicineId: med.id, ...boxToPayload(box) })
      .then(() => {
        toast(t('add.boxFor', { m: med.name }));
        setBox(emptyBox());
        onClose();
      })
      .catch(toastError);
  return (
    <Sheet open={open} onClose={onClose} title={t('add.boxFor', { m: med.name })}>
      <BoxFields value={box} onChange={setBox} showMore />
      <button className={`${btnPrimary} w-full mt-5`} disabled={!boxValid(box)} onClick={save}>
        {t('add.save')}
      </button>
    </Sheet>
  );
}

export function Boxes({ med }: { med: Medicine }) {
  const { t } = useT();
  const data = useCabinet((s) => s.data)!;
  const [adding, setAdding] = useState(false);
  const today = toDay(new Date());
  const boxes = livePackages(data.packages, med.id, med);
  return (
    <div>
      <div className="space-y-2">
        {boxes.map((p) => {
          const st = packageStatus(p, med, today, data.settings.expiringWithinDays);
          return (
            <div key={p.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${st.state === 'expired' ? 'border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/5' : 'border-slate-100 dark:border-slate-800'}`}>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className={`font-semibold tabular-nums ${st.state === 'expired' ? 'text-red-700 dark:text-red-300' : st.state === 'expiring' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-800 dark:text-slate-100'}`}>{formatExpiry(p.expiresOn)}</span>
                  {st.state === 'expired' && <Chip tone="red">{t('sym.expired')}</Chip>}
                  {st.openedLimit && <Chip tone="amber">{t('exp.afterOpening')} {formatDay(st.lastDay)}</Chip>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500 dark:text-slate-400">
                  {p.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={11} /> {p.location}
                    </span>
                  )}
                  {p.quantity != null && (
                    <span className="inline-flex items-center gap-1">
                      <Hash size={11} /> {t('cab.left', { n: p.quantity })}
                    </span>
                  )}
                  {p.openedAt && (
                    <span className="inline-flex items-center gap-1">
                      <PackageOpen size={11} /> {formatDay(p.openedAt)}
                    </span>
                  )}
                </div>
              </div>
              <BoxActions pkg={p} />
            </div>
          );
        })}
      </div>
      <button onClick={() => setAdding(true)} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 dark:text-teal-300 hover:underline">
        <Plus size={15} /> {t('det.addBox')}
      </button>
      <AddBoxSheet med={med} open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
