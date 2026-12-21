import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, ShoppingBag } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { packageStatus, formatExpiry } from '../utils/expiry';
import { toDay } from '../utils/dates';
import { PageHeader, SectionTitle, Empty, Chip } from '../components/shared/ui';
import { formEmoji } from '../components/shared/uiHelpers';
import { card, btnGhost } from '../components/shared/styles';
import { BoxActions, AddBoxSheet } from '../components/medicine/Boxes';
import type { Medicine } from '../types';

export function Expiry() {
  const { t } = useT();
  const data = useCabinet((s) => s.data)!;
  const [rebuy, setRebuy] = useState<Medicine | null>(null);
  const today = toDay(new Date());

  const groups = useMemo(() => {
    const byId = new Map(data.medicines.map((m) => [m.id, m]));
    const rows = data.packages
      .filter((p) => !p.archived && byId.get(p.medicineId) && !byId.get(p.medicineId)!.archived)
      .map((p) => ({ p, m: byId.get(p.medicineId)!, s: packageStatus(p, byId.get(p.medicineId), today, data.settings.expiringWithinDays) }))
      .sort((a, b) => a.s.lastDay.localeCompare(b.s.lastDay));
    const month = today.slice(0, 7);
    return [
      { key: 'exp.expired' as const, tone: 'red', rows: rows.filter((r) => r.s.state === 'expired') },
      { key: 'exp.month' as const, tone: 'amber', rows: rows.filter((r) => r.s.state !== 'expired' && r.s.lastDay.startsWith(month)) },
      { key: 'exp.next3' as const, tone: 'amber', rows: rows.filter((r) => r.s.state !== 'expired' && !r.s.lastDay.startsWith(month) && r.s.daysLeft <= 92) },
      { key: 'exp.later' as const, tone: 'neutral', rows: rows.filter((r) => r.s.daysLeft > 92) },
    ];
  }, [data, today]);

  const total = groups.reduce((s, g) => s + g.rows.length, 0);
  const problems = groups[0].rows.length + groups[1].rows.length;

  return (
    <div>
      <PageHeader title={t('exp.title')} subtitle={problems === 0 && total > 0 ? t('exp.allGood') : undefined} />
      {total === 0 && <Empty icon="📅" title={t('cab.empty')} />}
      {groups.map(
        (g) =>
          g.rows.length > 0 && (
            <section key={g.key}>
              <SectionTitle>
                <span className={g.tone === 'red' ? 'text-red-600 dark:text-red-400' : g.tone === 'amber' ? 'text-amber-600 dark:text-amber-400' : ''}>
                  {t(g.key)} · {g.rows.length}
                </span>
              </SectionTitle>
              <div className={`${card} divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden`}>
                {g.rows.map(({ p, m, s }) => (
                  <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="relative">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${s.state === 'expired' ? 'bg-red-50 dark:bg-red-500/10 grayscale' : 'bg-slate-100 dark:bg-slate-800'}`}>{formEmoji(m.info?.form)}</div>
                      <span className={`absolute -left-1 top-1/2 -translate-y-1/2 w-1 h-6 rounded-full ${s.state === 'expired' ? 'bg-red-500' : s.state === 'expiring' ? 'bg-amber-400' : 'bg-teal-400'}`} aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0">
                      <Link to={`/remedio/${m.id}`} className="font-medium text-slate-800 dark:text-slate-100 hover:text-teal-700 truncate block">
                        {m.name}
                      </Link>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold tabular-nums">{formatExpiry(p.expiresOn)}</span>
                        <span>{s.daysLeft < 0 ? t('exp.daysAgo', { count: -s.daysLeft }) : s.daysLeft === 0 ? t('exp.today') : t('exp.daysLeft', { count: s.daysLeft })}</span>
                        {s.openedLimit && <Chip tone="amber">{t('exp.afterOpening')}</Chip>}
                        {p.location && (
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin size={11} /> {p.location}
                          </span>
                        )}
                      </div>
                    </div>
                    {s.state === 'expired' && (
                      <button className={btnGhost} title={t('exp.boughtNew')} onClick={() => setRebuy(m)}>
                        <ShoppingBag size={15} /> <span className="hidden sm:inline">{t('exp.boughtNew')}</span>
                      </button>
                    )}
                    <BoxActions pkg={p} />
                  </div>
                ))}
              </div>
            </section>
          )
      )}
      {rebuy && <AddBoxSheet med={rebuy} open onClose={() => setRebuy(null)} />}
    </div>
  );
}
