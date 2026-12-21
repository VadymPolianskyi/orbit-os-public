import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { Medicine, Package } from '../../types';
import { useT } from '../../i18n';
import { formEmoji } from '../shared/uiHelpers';
import { Chip } from '../shared/ui';
import { AiChip } from './AiStatus';
import { formatExpiry, packageStatus } from '../../utils/expiry';
import { useCabinet } from '../../store/cabinetStore';

/** One medicine in the Cabinet list. */
export function MedicineRow({ med, boxes, today }: { med: Medicine; boxes: Package[]; today: string }) {
  const { t, tl } = useT();
  const within = useCabinet((s) => s.data?.settings.expiringWithinDays ?? 60);
  const statuses = boxes.map((p) => ({ p, s: packageStatus(p, med, today, within) }));
  const worst = statuses.find((x) => x.s.state === 'expired') ?? statuses.find((x) => x.s.state === 'expiring');
  const next = statuses.find((x) => x.s.state !== 'expired');
  const left = boxes.reduce<number | undefined>((sum, p) => (p.quantity == null ? sum : (sum ?? 0) + p.quantity), undefined);
  return (
    <Link
      to={`/remedio/${med.id}`}
      className="group flex items-center gap-3 px-4 py-3 hover:bg-slate-50 hover:dark:bg-slate-800/40 transition-colors"
    >
      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl flex-shrink-0">{formEmoji(med.info?.form ?? med.form)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-800 dark:text-slate-100 truncate">{med.name}</span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
          {med.info ? med.info.ingredients.map((i) => `${tl(i.name)} ${i.amount}${i.unit}`).join(' + ') : med.hintIngredients ?? '—'}
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          <AiChip med={med} />
          {worst?.s.state === 'expired' && <Chip tone="red">{t('sym.expiredOn', { d: formatExpiry(worst.p.expiresOn) })}</Chip>}
          {worst?.s.state === 'expiring' && <Chip tone="amber">{t('chip.expiresIn', { d: formatExpiry(worst.p.expiresOn) })}</Chip>}
          {!worst && next && <Chip>{t('chip.expiresIn', { d: formatExpiry(next.p.expiresOn) })}</Chip>}
          {boxes.length > 1 && <Chip>{t('cab.boxes', { count: boxes.length })}</Chip>}
          {left != null && <Chip>{t('cab.left', { n: left })}</Chip>}
        </div>
      </div>
      <ChevronRight size={16} className="text-slate-300 dark:text-slate-600 group-hover:text-slate-500 flex-shrink-0" />
    </Link>
  );
}
