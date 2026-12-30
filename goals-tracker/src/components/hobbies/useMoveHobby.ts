import { useHobbyStore } from '../../store/hobbyStore';
import { toast } from '../../store/toastStore';
import { costsOf, monthOf } from '../../utils/hobbyCosts';
import { stageOf } from '../../utils/hobbyPlan';
import { todayKey } from '../../utils/habitStats';
import type { Hobby, HobbyStage } from '../../types';
import { t } from '../../i18n';

/**
 * Moves a hobby in the plan. Stopping one whose payment in Finança keeps coming asks, right there,
 * whether to stop paying after this month too: moving a card must never touch money on its own.
 */
export function useMoveHobby() {
  const { moveTo, saveCost } = useHobbyStore();
  return (h: Hobby, stage: HobbyStage, startsOn?: string) => {
    if (stageOf(h) === stage) return;
    const undo = moveTo(h.id, stage, startsOn);
    const today = todayKey();
    const paying = costsOf(h).filter((c) => c.bill?.own && c.every !== 'once' && (!c.lastOn || monthOf(c.lastOn) > monthOf(today)));
    const params = { name: h.name, stage: t(`hobbies.stage.${stage}`) };
    if (stageOf(h) === 'now' && paying.length > 0) {
      toast(t('hobbies.plan.stillPaying', params), {
        duration: 12_000,
        action: { label: t('hobbies.plan.stopPaying'), onClick: () => paying.forEach((c) => saveCost(h.id, { ...c, lastOn: today })) },
      });
      return;
    }
    toast(t('hobbies.plan.moved', params), { tone: 'success', action: { label: t('shared.undo'), onClick: undo } });
  };
}
