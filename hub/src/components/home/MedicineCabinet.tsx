import { AlertOctagon, Clock, ShieldCheck } from 'lucide-react';
import type { SaudeSummary } from '../../types';
import { t } from '../../i18n';
import { formatExpiry } from '../../utils/saude';

/** Cabinet health: boxes fine / expiring / expired as one bar, then the boxes to deal with. */
export function MedicineCabinet({ saude }: { saude: SaudeSummary }) {
  const ok = Math.max(0, saude.packageCount - saude.expiredCount - saude.expiringCount);
  const total = Math.max(1, saude.packageCount);
  const parts = [
    { key: 'ok', n: ok, color: 'var(--status-good)', label: 'cabinet.ok' as const, icon: ShieldCheck, text: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'expiring', n: saude.expiringCount, color: 'var(--status-warning)', label: 'cabinet.expiring' as const, icon: Clock, text: 'text-amber-600 dark:text-amber-400' },
    { key: 'expired', n: saude.expiredCount, color: 'var(--status-critical)', label: 'cabinet.expired' as const, icon: AlertOctagon, text: 'text-red-600 dark:text-red-400' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <span className="text-3xl font-bold text-slate-900 dark:text-slate-50">{saude.total}</span>
        <span className="text-sm text-slate-500 dark:text-slate-400 pb-1">
          {t('cabinet.boxes', { count: saude.packageCount })}
        </span>
      </div>
      {saude.packageCount > 0 && (
        <div className="space-y-2">
          <div className="flex h-3 w-full overflow-hidden rounded-full gap-[2px]" role="img" aria-label={t('cabinet.barAria', { ok, expiring: saude.expiringCount, expired: saude.expiredCount })}>
            {parts.filter((p) => p.n > 0).map((p) => (
              <div key={p.key} style={{ width: `${(p.n / total) * 100}%`, background: p.color }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {parts.map(({ key, n, label, icon: Icon, text }) => (
              <span key={key} className={`inline-flex items-center gap-1 ${n > 0 ? text : 'text-slate-400 dark:text-slate-500'}`}>
                <Icon size={13} /> {t(label, { count: n })}
              </span>
            ))}
          </div>
        </div>
      )}
      {saude.expiringList.length > 0 ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 -mx-1">
          {saude.expiringList.map((m, i) => (
            <li key={`${m.name}-${m.expiresOn}-${i}`} className="flex items-center gap-3 px-1 py-2">
              <span className={`w-1.5 h-6 rounded-full flex-shrink-0`} style={{ background: m.state === 'expired' ? 'var(--status-critical)' : 'var(--status-warning)' }} />
              <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{m.name}</span>
              <span className={`ml-auto text-xs font-medium whitespace-nowrap ${m.state === 'expired' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {t(m.state === 'expired' ? 'cabinet.expiredOn' : 'cabinet.expiresOn', { when: formatExpiry(m.expiresOn) })}
              </span>
            </li>
          ))}
        </ul>
      ) : saude.nextExpiring ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('cabinet.nothingExpiring')} <span className="font-medium text-slate-700 dark:text-slate-200">{saude.nextExpiring.name}</span>
          {t('cabinet.nextWhen', { when: formatExpiry(saude.nextExpiring.expiresOn) })}
        </p>
      ) : null}
      {saude.nothingForFever && <p className="text-xs text-amber-600 dark:text-amber-400">{t('cabinet.noFever')}</p>}
    </div>
  );
}
