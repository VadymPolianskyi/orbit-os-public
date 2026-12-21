import { SECTIONS, type SectionId } from '../../selectors/vehicleSections';
import { t } from '../../i18n';

export type GarageTab = 'overview' | SectionId | 'specs';

export const GARAGE_TABS: { id: GarageTab; readonly label: string; icon: string }[] = [
  { id: 'overview', get label() { return t('garage.tab.overview'); }, icon: '✨' },
  ...SECTIONS.map((s) => ({ id: s.id as GarageTab, get label() { return s.label; }, icon: s.icon })),
  { id: 'specs', get label() { return t('garage.tab.specs'); }, icon: '📋' },
];

export function isGarageTab(v: string | null): v is GarageTab {
  return GARAGE_TABS.some((t) => t.id === v);
}

