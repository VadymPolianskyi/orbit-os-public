import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Plus, ShoppingCart } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { livePackages, packageStatus } from '../utils/expiry';
import { medicineMatches } from '../utils/search';
import { countBySymptom } from '../utils/ranking';
import { toDay } from '../utils/dates';
import { PageHeader, Empty } from '../components/shared/ui';
import { card, input, btnPrimary } from '../components/shared/styles';
import { MedicineRow } from '../components/medicine/MedicineRow';
import { SYMPTOMS_BY_ID } from '../data/symptoms';

type Filter = 'all' | 'expiring' | 'expired' | 'review' | 'archived';

export function Cabinet() {
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const [params, setParams] = useSearchParams();
  const filter = (params.get('f') as Filter) || 'all';
  const [q, setQ] = useState('');
  const today = toDay(new Date());

  const rows = useMemo(() => {
    return data.medicines
      .map((m) => {
        const boxes = livePackages(data.packages, m.id, m);
        const states = boxes.map((p) => packageStatus(p, m, today, data.settings.expiringWithinDays).state);
        return { m, boxes, states };
      })
      .filter(({ m, states }) => {
        if (filter === 'archived') return Boolean(m.archived);
        if (m.archived) return false;
        if (filter === 'expired') return states.includes('expired');
        if (filter === 'expiring') return states.includes('expiring');
        if (filter === 'review') return m.status === 'needs-review' || Boolean(m.proposal) || m.status === 'failed';
        return true;
      })
      .filter(({ m }) => medicineMatches(m, q))
      .sort((a, b) => a.m.name.localeCompare(b.m.name));
  }, [data, filter, q, today]);

  // Symptoms you relied on (have a medicine for) but where nothing valid is left.
  const shopping = useMemo(() => {
    const valid = countBySymptom(data, new Date());
    const covered = new Set(data.medicines.filter((m) => m.info && !m.archived).flatMap((m) => m.info!.indications.filter((i) => i.role === 'primary').map((i) => i.symptomId)));
    return [...covered].filter((s) => !valid[s] && SYMPTOMS_BY_ID[s]);
  }, [data]);

  const FILTERS: { id: Filter; label: string }[] = [
    { id: 'all', label: t('cab.all') },
    { id: 'expiring', label: t('cab.expiring') },
    { id: 'expired', label: t('cab.expired') },
    { id: 'review', label: t('cab.review') },
    { id: 'archived', label: t('cab.archived') },
  ];

  return (
    <div>
      <PageHeader
        title={t('cab.title')}
        right={
          <Link to="/adicionar" className={btnPrimary}>
            <Plus size={16} /> {t('nav.add')}
          </Link>
        }
      />
      <div className="relative mb-3">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cab.search')} className={`${input} pl-9`} aria-label={t('cab.search')} />
      </div>
      <div className="flex gap-1.5 mb-4 overflow-x-auto scrollbar-thin pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setParams(f.id === 'all' ? {} : { f: f.id })}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition ${filter === f.id ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-300'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className={`${card} divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden`}>
        {rows.length === 0 ? <Empty icon="🗄️" title={t('cab.empty')} /> : rows.map(({ m, boxes }) => <MedicineRow key={m.id} med={m} boxes={boxes} today={today} />)}
      </div>

      {filter === 'all' && shopping.length > 0 && (
        <div className={`${card} mt-5 p-4`}>
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
            <ShoppingCart size={16} className="text-teal-600" /> {t('cab.shopping')}
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('cab.shoppingHint')}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {shopping.map((s) => (
              <span key={s} className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-sm text-slate-700 dark:text-slate-200">
                {SYMPTOMS_BY_ID[s].emoji} {tl(SYMPTOMS_BY_ID[s].label)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
