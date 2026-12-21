// The summary pushed to the hub (type 'summary', source 'orbit-saude'). Shape
// must match hub/src/types SaudeSummary.
import type { CabinetData } from '../types';
import { packageStatus, lastValidDay } from './expiry';
import { countBySymptom } from './ranking';
import { daysBetween, toDay } from './dates';
import { t } from '../i18n';

export interface SaudeSummary {
  loaded: boolean;
  total: number;
  expiredCount: number;
  expiringCount: number;
  nextExpiring: { name: string; expiresOn: string } | null;
  needsReviewCount: number;
  pendingCount: number;
  documentCount: number;
  nextFollowUp: { title: string; personName: string; date: string } | null;
  nothingForFever?: boolean;
  /** Boxes in the cabinet (not archived) — `expiredCount` + `expiringCount` + the ones still fine. */
  packageCount: number;
  /** Up to 6 boxes that need attention: expired first (oldest first), then expiring soonest. */
  expiringList: { name: string; expiresOn: string; state: 'expired' | 'expiring' }[];
}

export function buildSummary(data: CabinetData, now: Date): SaudeSummary {
  const today = toDay(now);
  const meds = data.medicines.filter((m) => !m.archived);
  const byId = new Map(meds.map((m) => [m.id, m]));
  let expiredCount = 0;
  let expiringCount = 0;
  let nextExpiring: SaudeSummary['nextExpiring'] = null;
  let nextDay = '';
  let packageCount = 0;
  const attention: { name: string; expiresOn: string; state: 'expired' | 'expiring'; day: string }[] = [];
  for (const p of data.packages) {
    const med = byId.get(p.medicineId);
    if (p.archived || !med) continue;
    packageCount++;
    const st = packageStatus(p, med, today, data.settings.expiringWithinDays);
    if (st.state === 'expired' || st.state === 'expiring') {
      attention.push({ name: med.name, expiresOn: p.expiresOn, state: st.state, day: lastValidDay(p, med.info?.shelfLifeAfterOpeningDays) });
    }
    if (st.state === 'expired') expiredCount++;
    else {
      if (st.state === 'expiring') expiringCount++;
      const day = lastValidDay(p, med.info?.shelfLifeAfterOpeningDays);
      if (!nextDay || day < nextDay) {
        nextDay = day;
        nextExpiring = { name: med.name, expiresOn: p.expiresOn };
      }
    }
  }
  const docs = data.documents.filter((d) => !d.deletedAt);
  const followUps = docs
    .filter((d) => d.followUpOn && daysBetween(today, d.followUpOn) >= 0)
    .sort((a, b) => a.followUpOn!.localeCompare(b.followUpOn!));
  const fu = followUps[0];
  return {
    loaded: true,
    total: meds.length,
    expiredCount,
    expiringCount,
    nextExpiring,
    needsReviewCount: meds.filter((m) => m.status === 'needs-review' || m.proposal).length,
    pendingCount: meds.filter((m) => m.aiState).length + docs.filter((d) => d.aiState).length,
    documentCount: docs.length,
    nextFollowUp: fu ? { title: fu.title ?? t('doc.lab'), personName: data.people.find((p) => p.id === fu.personId)?.name ?? '', date: fu.followUpOn! } : null,
    nothingForFever: meds.length > 0 && !countBySymptom(data, now)['fever'],
    packageCount,
    expiringList: attention
      .sort((a, b) => (a.state === b.state ? a.day.localeCompare(b.day) : a.state === 'expired' ? -1 : 1))
      .slice(0, 6)
      .map(({ name, expiresOn, state }) => ({ name, expiresOn, state })),
  };
}

/** Count for the hub's attention badge: expired boxes + medicines waiting for review. */
export function attentionCount(s: SaudeSummary): number {
  return s.expiredCount + s.needsReviewCount;
}
