import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, AlertTriangle, Clock, ClipboardCheck, Plus } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { SYMPTOMS, SYMPTOM_GROUPS, SYMPTOMS_BY_ID } from '../data/symptoms';
import { countBySymptom } from '../utils/ranking';
import { symptomMatches, medicineMatches } from '../utils/search';
import { buildSummary } from '../utils/summary';
import { PersonSwitcher, Empty, SectionTitle } from '../components/shared/ui';
import { input, btnPrimary } from '../components/shared/styles';
import { formEmoji } from '../components/shared/uiHelpers';
import { AskLink } from '../components/advice/AskLink';
import type { Symptom } from '../types';
import { useNow } from '../hooks/useNow';

function SymptomTile({ s, count }: { s: Symptom; count: number }) {
  const { t, tl } = useT();
  const none = count === 0;
  return (
    <Link
      to={`/sintoma/${s.id}`}
      className={`group relative flex flex-col items-start gap-2 rounded-2xl border p-3.5 min-h-[92px] transition active:scale-[0.97] ${
        none
          ? 'border-dashed border-slate-200 dark:border-slate-800 bg-transparent opacity-70 hover:opacity-100'
          : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-md hover:border-teal-200 hover:dark:border-teal-500/40 hover:-translate-y-0.5'
      }`}
    >
      <span className="text-2xl leading-none" aria-hidden>
        {s.emoji}
      </span>
      <span className="text-sm font-medium text-slate-800 dark:text-slate-100 leading-tight">{tl(s.label)}</span>
      {none ? (
        <span className="text-[11px] text-slate-400 dark:text-slate-500">{t('feel.nothing')}</span>
      ) : (
        <span className="absolute top-3 right-3 min-w-[22px] h-[22px] px-1.5 rounded-full bg-teal-500 text-white text-xs font-bold flex items-center justify-center">{count}</span>
      )}
    </Link>
  );
}

export function Feel() {
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const now = useNow(60000);
  const [q, setQ] = useState('');
  const counts = useMemo(() => countBySymptom(data, now), [data, now]);
  const summary = useMemo(() => buildSummary(data, now), [data, now]);
  const personId = data.settings.activePersonId;
  const recent = useMemo(() => {
    const ids: string[] = [];
    for (const d of [...data.doseLog].filter((x) => x.personId === personId && x.symptomId).sort((a, b) => b.takenAt.localeCompare(a.takenAt))) {
      if (!ids.includes(d.symptomId!) && SYMPTOMS_BY_ID[d.symptomId!]) ids.push(d.symptomId!);
      if (ids.length >= 5) break;
    }
    return ids;
  }, [data.doseLog, personId]);

  const query = q.trim();
  const symptomHits = query ? SYMPTOMS.filter((s) => symptomMatches(s, query)) : [];
  const medHits = query ? data.medicines.filter((m) => !m.archived && medicineMatches(m, query)) : [];
  const empty = data.medicines.filter((m) => !m.archived).length === 0;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h1 className="flex-1 min-w-[200px] text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{t('feel.title')}</h1>
        <PersonSwitcher />
      </div>

      {(summary.expiredCount > 0 || summary.expiringCount > 0 || summary.needsReviewCount > 0) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {summary.expiredCount > 0 && (
            <Link to="/validade" className="inline-flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 px-3 py-2 text-sm text-red-700 dark:text-red-300 hover:bg-red-100 hover:dark:bg-red-500/15">
              <AlertTriangle size={15} /> {t('alert.expired', { count: summary.expiredCount })}
            </Link>
          )}
          {summary.expiringCount > 0 && (
            <Link to="/validade" className="inline-flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 px-3 py-2 text-sm text-amber-700 dark:text-amber-300 hover:bg-amber-100 hover:dark:bg-amber-500/15">
              <Clock size={15} /> {t('alert.expiring', { count: summary.expiringCount })}
            </Link>
          )}
          {summary.needsReviewCount > 0 && (
            <Link to="/armario?f=review" className="inline-flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 px-3 py-2 text-sm text-amber-700 dark:text-amber-300 hover:bg-amber-100 hover:dark:bg-amber-500/15">
              <ClipboardCheck size={15} /> {t('alert.review', { count: summary.needsReviewCount })}
            </Link>
          )}
        </div>
      )}

      <div className="relative mb-2">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('feel.search')} className={`${input} pl-10 py-3 text-base rounded-2xl`} aria-label={t('feel.search')} />
      </div>

      {!query && <AskLink />}

      {empty && !query && (
        <Empty
          icon="🧰"
          title={t('feel.emptyTitle')}
          body={t('feel.emptyBody')}
          action={
            <Link to="/adicionar" className={btnPrimary}>
              <Plus size={16} /> {t('nav.add')}
            </Link>
          }
        />
      )}

      {query ? (
        <div>
          {symptomHits.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mt-4">
              {symptomHits.map((s) => (
                <SymptomTile key={s.id} s={s} count={counts[s.id] ?? 0} />
              ))}
            </div>
          )}
          {medHits.length > 0 && (
            <>
              <SectionTitle>{t('feel.medicines')}</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {medHits.map((m) => (
                  <Link key={m.id} to={`/remedio/${m.id}`} className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 hover:border-teal-300">
                    <span>{formEmoji(m.info?.form)}</span> {m.name}
                  </Link>
                ))}
              </div>
            </>
          )}
          {symptomHits.length === 0 && medHits.length === 0 && <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">{t('feel.noResults')}</p>}
        </div>
      ) : (
        !empty && (
          <>
            {recent.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-450">{t('feel.recent')}:</span>
                {recent.map((id) => (
                  <Link key={id} to={`/sintoma/${id}`} className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1 text-sm text-slate-700 dark:text-slate-200 hover:border-teal-400">
                    {SYMPTOMS_BY_ID[id].emoji} {tl(SYMPTOMS_BY_ID[id].label)}
                  </Link>
                ))}
              </div>
            )}
            {SYMPTOM_GROUPS.map((g) => {
              const items = SYMPTOMS.filter((s) => s.group === g.id);
              return (
                <section key={g.id}>
                  <SectionTitle>
                    <span aria-hidden>{g.emoji}</span> {tl(g.label)}
                  </SectionTitle>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
                    {items.map((s) => (
                      <SymptomTile key={s.id} s={s} count={counts[s.id] ?? 0} />
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )
      )}
    </div>
  );
}
