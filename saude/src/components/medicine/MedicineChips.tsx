import { Utensils, UtensilsCrossed, Sun, Moon, BedDouble, Clock, FileText, Bed } from 'lucide-react';
import type { MedicineInfo } from '../../types';
import { useT } from '../../i18n';
import { Chip } from '../shared/ui';

export function MedicineChips({ info, compact = false }: { info: MedicineInfo; compact?: boolean }) {
  const { t } = useT();
  const { food, timeOfDay } = info.administration;
  const drowsy = info.warnings.some((w) => w.kind === 'drowsiness');
  return (
    <>
      {food === 'with' && <Chip tone="teal" icon={<Utensils size={11} />}>{t('chip.withFood')}</Chip>}
      {food === 'without' && <Chip tone="amber" icon={<UtensilsCrossed size={11} />}>{t('chip.withoutFood')}</Chip>}
      {food === 'either' && !compact && <Chip icon={<Utensils size={11} />}>{t('chip.eitherFood')}</Chip>}
      {timeOfDay === 'morning' && <Chip icon={<Sun size={11} />}>{t('chip.morning')}</Chip>}
      {timeOfDay === 'evening' && <Chip icon={<Moon size={11} />}>{t('chip.evening')}</Chip>}
      {timeOfDay === 'bedtime' && <Chip icon={<BedDouble size={11} />}>{t('chip.bedtime')}</Chip>}
      {timeOfDay === 'any' && !compact && <Chip icon={<Clock size={11} />}>{t('chip.anyTime')}</Chip>}
      {info.prescription === 'rx' && <Chip tone="red" icon={<FileText size={11} />}>{t('chip.rx')}</Chip>}
      {info.prescription === 'controlled' && <Chip tone="red" icon={<FileText size={11} />}>{t('chip.controlled')}</Chip>}
      {drowsy && <Chip tone="violet" icon={<Bed size={11} />}>{t('chip.drowsy')}</Chip>}
    </>
  );
}
