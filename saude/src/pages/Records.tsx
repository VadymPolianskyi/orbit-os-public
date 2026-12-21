import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Upload, Loader2, CalendarClock, Download, CheckSquare, Square, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT, type StringKey } from '../i18n';
import { toast, toastError } from '../store/toastStore';
import { formatLabValue, labSeries, outOfRange, type LabSeries } from '../utils/trends';
import { prepareDocumentFile, downloadUrl } from '../utils/files';
import { norm } from '../utils/search';
import { PageHeader, SectionTitle, Empty, Chip } from '../components/shared/ui';
import { card, input, btnSecondary } from '../components/shared/styles';
import { LabChart } from '../components/records/LabChart';
import { MeasureHistory } from '../components/records/MeasureHistory';
import { HealthCard, PersonTabs } from '../components/records/PersonHealth';
import { DOC_ICON, DOC_TYPES } from '../components/records/docMeta';
import type { DocumentType, MedicalDocument } from '../types';
import { formatDay } from '../utils/dates';


function TrendCard({ s, onOpen, fill = false }: { s: LabSeries; onOpen: () => void; fill?: boolean }) {
  const { tl, locale } = useT();
  const last = s.points[s.points.length - 1];
  const prev = s.points[s.points.length - 2];
  const Trend = !prev ? Minus : last.value > prev.value ? TrendingUp : last.value < prev.value ? TrendingDown : Minus;
  const off = last.flag === 'high' || last.flag === 'low';
  return (
    <button onClick={onOpen} className={`${card} p-3 text-left ${fill ? 'w-full' : 'w-44 flex-shrink-0'} hover:border-teal-300 hover:dark:border-teal-500/40 transition`}>
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{tl(s.label)}</div>
      <div className="flex items-baseline gap-1.5 mt-0.5">
        <span className={`text-lg font-bold tabular-nums ${off ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-50'}`}>{formatLabValue(last.value, locale)}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{s.unit}</span>
        <Trend size={14} className="ml-auto text-slate-400" />
      </div>
      {s.points.length > 1 && (
        <div className="h-10 -mx-1">
          <LabChart series={s} height={40} mini />
        </div>
      )}
    </button>
  );
}

export function Records() {
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const personId = data.settings.activePersonId;
  const person = data.people.find((p) => p.id === personId) ?? data.people[0];
  const [q, setQ] = useState('');
  const [type, setType] = useState<DocumentType | 'all'>('all');
  const [uploading, setUploading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openSeries, setOpenSeries] = useState<LabSeries | null>(null);
  const [allTrends, setAllTrends] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const docs = useMemo(
    () =>
      data.documents
        .filter((d) => !d.deletedAt && d.personId === personId)
        .filter((d) => type === 'all' || d.type === type)
        .filter((d) => {
          const nq = norm(q);
          if (!nq) return true;
          const hay = [d.title, d.provider, d.doctor, ...(d.ai ? Object.values(d.ai.summary) : []), ...(d.ai?.labResults?.flatMap((r) => [r.analyteKey, ...Object.values(r.label)]) ?? []), ...(d.ai?.prescribed?.map((p) => p.name) ?? [])];
          return hay.some((h) => h && norm(h).includes(nq));
        })
        .sort((a, b) => (b.date ?? b.uploadedAt).localeCompare(a.date ?? a.uploadedAt)),
    [data.documents, personId, type, q]
  );
  const series = useMemo(() => labSeries(data.documents, personId), [data.documents, personId]);
  const byYear = useMemo(() => {
    const m = new Map<string, MedicalDocument[]>();
    for (const d of docs) {
      const y = (d.date ?? d.uploadedAt).slice(0, 4);
      m.set(y, [...(m.get(y) ?? []), d]);
    }
    return [...m.entries()];
  }, [docs]);

  const upload = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const prepared = await Promise.all(Array.from(files).map(prepareDocumentFile));
      // Each PDF is its own document (a report per date); photos together are pages of one.
      const pdfs = prepared.filter((f) => f.mime === 'application/pdf');
      const photos = prepared.filter((f) => f.mime !== 'application/pdf');
      const groups = [...pdfs.map((f) => [f]), ...(photos.length ? [photos] : [])];
      let read = 0;
      let queued = false;
      for (const group of groups) {
        const doc = await mutate<MedicalDocument>('POST', '/documents', { personId, files: group });
        read += doc.ai?.labResults?.length ?? 0;
        queued ||= Boolean(doc.aiState);
        if (doc.personId !== personId) toast(t('rec.filedUnder', { name: data.people.find((p) => p.id === doc.personId)?.name ?? '' }));
      }
      if (read) toast(t('rec.readResults', { n: read }));
      if (queued) toast(t('rec.reading'));
    } catch (err) {
      toastError(err);
    } finally {
      setUploading(false);
    }
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  return (
    <div>
      <PageHeader title={t('rec.title')} />
      <PersonTabs people={data.people} activeId={person.id} documents={data.documents} />
      <HealthCard person={person} documents={data.documents} onOpen={setOpenSeries} />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void upload(e.dataTransfer.files);
        }}
        onClick={() => fileRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
        className={`mb-5 flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center cursor-pointer transition ${drag ? 'border-teal-400 bg-teal-50 dark:bg-teal-500/10' : 'border-slate-200 dark:border-slate-700 hover:border-teal-300 hover:bg-white hover:dark:bg-slate-900'}`}
      >
        {uploading ? <Loader2 className="animate-spin text-teal-600" /> : <Upload className="text-teal-600" />}
        <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{t('rec.drop', { name: person.name })}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{t('rec.dropOne')}</div>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => void upload(e.target.files)} />
      </div>

      {series.length > 0 && (
        <>
          <SectionTitle
            right={
              series.length > 4 && (
                <button className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline" onClick={() => setAllTrends((v) => !v)}>
                  {allTrends ? t('rec.hideFile') : t('rec.allMeasures', { n: series.length })}
                </button>
              )
            }
          >
            {t('rec.trends')}
          </SectionTitle>
          <div className={allTrends ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5' : 'flex gap-2.5 overflow-x-auto scrollbar-thin pb-2 -mx-1 px-1'}>
            {(allTrends ? series : series.slice(0, 12)).map((s) => (
              <TrendCard key={s.analyteKey} s={s} fill={allTrends} onOpen={() => setOpenSeries(s)} />
            ))}
          </div>
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('rec.search')} className={`${input} pl-9`} aria-label={t('rec.search')} />
        </div>
        <button
          className={btnSecondary}
          onClick={() => {
            setSelecting((v) => !v);
            setSelected(new Set());
          }}
        >
          <CheckSquare size={15} /> {t('rec.select')}
        </button>
        {selecting && selected.size > 0 && (
          <button className={btnSecondary} onClick={() => downloadUrl(`/api/documents/export?ids=${[...selected].join(',')}`)}>
            <Download size={15} /> {t('rec.exportSel', { n: selected.size })}
          </button>
        )}
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto scrollbar-thin pb-1">
        {(['all', ...DOC_TYPES] as const).map((ty) => (
          <button
            key={ty}
            onClick={() => setType(ty)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition ${type === ty ? 'bg-teal-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-300'}`}
          >
            {ty === 'all' ? t('cab.all') : t(`doc.${ty}` as StringKey)}
          </button>
        ))}
      </div>

      {docs.length === 0 && <Empty icon="🗂️" title={t('rec.empty', { name: person.name })} />}
      {byYear.map(([year, list]) => (
        <section key={year}>
          <SectionTitle>{year}</SectionTitle>
          <div className={`${card} divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden`}>
            {list.map((d) => {
              const Icon = DOC_ICON[d.type];
              const off = outOfRange(d);
              const inner = (
                <>
                  {selecting && (selected.has(d.id) ? <CheckSquare size={18} className="text-teal-600 flex-shrink-0" /> : <Square size={18} className="text-slate-300 flex-shrink-0" />)}
                  <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 flex items-center justify-center flex-shrink-0">
                    <Icon size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100 truncate">{d.title ?? d.files[0]?.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {(d.date ? formatDay(d.date) : '—')} {d.provider ? `· ${d.provider}` : ''} {d.doctor ? `· ${d.doctor}` : ''}
                    </div>
                    {d.ai && <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{tl(d.ai.summary)}</div>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {d.aiState && (
                      <Chip tone="violet" icon={<Loader2 size={11} className="animate-spin" />}>
                        {t('rec.reading')}
                      </Chip>
                    )}
                    {off > 0 && <Chip tone="red">{t('rec.outOfRange', { n: off })}</Chip>}
                    {d.followUpOn && (
                      <Chip tone="amber" icon={<CalendarClock size={11} />}>
                        {d.followUpOn.split('-').reverse().slice(1).join('/')}
                      </Chip>
                    )}
                    {d.aiError && <Chip tone="red">!</Chip>}
                  </div>
                </>
              );
              return selecting ? (
                <button key={d.id} onClick={() => toggle(d.id)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 hover:dark:bg-slate-800/40">
                  {inner}
                </button>
              ) : (
                <Link key={d.id} to={`/exames/${d.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 hover:dark:bg-slate-800/40">
                  {inner}
                </Link>
              );
            })}
          </div>
        </section>
      ))}

      <MeasureHistory series={openSeries} onClose={() => setOpenSeries(null)} />
    </div>
  );
}
