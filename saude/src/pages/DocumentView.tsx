import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Sparkles, Loader2, Trash2, Plus, Check, AlertTriangle, FileText, ChevronDown, ChevronUp, ExternalLink, ChevronRight } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT, type StringKey } from '../i18n';
import { toast, toastError } from '../store/toastStore';
import { documentFileUrl } from '../api/client';
import { norm } from '../utils/search';
import { SectionTitle, Chip } from '../components/shared/ui';
import { card, input, label, btnGhost, btnSecondary } from '../components/shared/styles';
import { Confirm } from '../components/shared/Sheet';
import { DOC_ICON, DOC_TYPES } from '../components/records/docMeta';
import type { MedicalDocument } from '../types';
import { changeInDoc, formatLabValue, labSeries, type LabSeries } from '../utils/trends';
import { MeasureHistory } from '../components/records/MeasureHistory';
import { formatDay } from '../utils/dates';

type MetaKey = 'type' | 'date' | 'title' | 'provider' | 'doctor' | 'followUpOn';

export function DocumentView() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { t, tl, locale } = useT();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const doc = data.documents.find((d) => d.id === id && !d.deletedAt);
  const [askRead, setAskRead] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [page, setPage] = useState(0);
  const [showFile, setShowFile] = useState(false);
  const [history, setHistory] = useState<LabSeries | null>(null);
  const series = useMemo(() => (doc ? labSeries(data.documents, doc.personId) : []), [data.documents, doc]);
  if (!doc) return <Navigate to="/exames" replace />;
  const Icon = DOC_ICON[doc.type];
  const file = doc.files[page];
  const byCode = Boolean(doc.ai?.model.startsWith('code:')); // read from the PDF's text, not by Gemini
  // Parsed results are the main view; the file itself becomes an optional link below them.
  const parsed = Boolean(doc.ai?.labResults?.length);
  const seriesOf = (key: string) => series.find((s) => s.analyteKey === key);

  const save = (key: MetaKey | 'personId', value: string) => {
    const current = (doc as unknown as Record<string, string | undefined>)[key] ?? '';
    if (value === current) return;
    mutate('PATCH', `/documents/${doc.id}`, { [key]: value === '' ? null : value }).catch(toastError);
  };

  const remove = () =>
    mutate('DELETE', `/documents/${doc.id}`)
      .then(() => {
        navigate('/exames');
        toast(t('rec.deleted'), { action: { label: t('det.undo'), run: () => void mutate('POST', `/documents/${doc.id}/restore`).catch(toastError) } });
      })
      .catch(toastError);

  const cabinetMatch = (name: string) => {
    const first = norm(name).split(/\s+/)[0];
    return data.medicines.find((m) => !m.archived && first && norm(m.name).includes(first));
  };

  const field = (key: MetaKey, l: StringKey, type = 'text') => (
    <div>
      <label className={label} htmlFor={`doc-${key}`}>
        {t(l)}
      </label>
      <input id={`doc-${key}`} key={`${doc.id}-${key}-${(doc as MedicalDocument)[key] ?? ''}`} type={type} defaultValue={(doc as MedicalDocument)[key] ?? ''} onBlur={(e) => save(key, e.target.value)} className={input} />
    </div>
  );

  return (
    <div>
      <Link to="/exames" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600 mb-3">
        <ArrowLeft size={15} /> {t('nav.records')}
      </Link>
      <div className="flex flex-wrap items-start gap-3 mb-5">
        <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 flex items-center justify-center">
          <Icon size={22} />
        </div>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{doc.title ?? doc.files[0]?.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t(`doc.${doc.type}` as StringKey)} · {(doc.date ? formatDay(doc.date) : '—')} · {data.people.find((p) => p.id === doc.personId)?.name}
          </p>
        </div>
        <div className="flex gap-2">
          {!parsed && (
            <a href={documentFileUrl(doc.id, page, true)} className={btnSecondary}>
              <Download size={15} /> {t('rec.download')}
            </a>
          )}
          <button className={`${btnGhost} hover:!text-red-600`} onClick={() => setAskDelete(true)} aria-label={t('common.delete')}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className={parsed ? 'max-w-3xl' : 'grid lg:grid-cols-2 gap-4'}>
        {!parsed && (
          <div className="space-y-2">
            <div className={`${card} overflow-hidden bg-slate-100 dark:bg-slate-800`}>
              {file?.mime === 'application/pdf' ? (
                <iframe title={file.name} src={documentFileUrl(doc.id, page)} className="w-full h-[70vh]" />
              ) : file ? (
                <a href={documentFileUrl(doc.id, page)} target="_blank" rel="noreferrer">
                  <img src={documentFileUrl(doc.id, page)} alt={file.name} className="w-full" />
                </a>
              ) : null}
            </div>
            {doc.files.length > 1 && (
              <div className="flex gap-1.5 flex-wrap">
                {doc.files.map((f, i) => (
                  <button key={f.storedAs} onClick={() => setPage(i)} className={`px-2.5 py-1 rounded-lg text-xs ${i === page ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                    {t('rec.page', { n: i + 1 })}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="space-y-4">
          {doc.aiState ? (
            <div className={`${card} p-4 flex items-center gap-2 text-sm text-violet-700 dark:text-violet-300`}>
              <Loader2 size={16} className="animate-spin" /> {t('rec.reading')}
            </div>
          ) : doc.aiError ? (
            <div className="rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200 flex gap-2">
              <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" /> {doc.aiError.message}
            </div>
          ) : null}

          {doc.ai ? (
            <div className={`${card} p-5`}>
              <p className="text-base text-slate-800 dark:text-slate-100 leading-relaxed">{tl(doc.ai.summary)}</p>
              {doc.ai.labResults && doc.ai.labResults.length > 0 && (
                <>
                  <SectionTitle>{t('rec.results')}</SectionTitle>
                  <div className="-mx-2 overflow-x-auto">
                    <table className="w-full text-sm">
                      <tbody>
                        {doc.ai.labResults.map((r, i) => {
                          const off = r.flag === 'high' || r.flag === 'low';
                          const s = typeof r.value === 'number' ? seriesOf(r.analyteKey) : undefined;
                          const delta = changeInDoc(s, doc.id);
                          const up = (delta?.change ?? 0) > 0;
                          return (
                            <tr
                              key={`${r.analyteKey}-${i}`}
                              onClick={s ? () => setHistory(s) : undefined}
                              onKeyDown={s ? (e) => (e.key === 'Enter' || e.key === ' ') && setHistory(s) : undefined}
                              tabIndex={s ? 0 : undefined}
                              role={s ? 'button' : undefined}
                              aria-label={s ? t('hist.open', { name: tl(r.label) }) : undefined}
                              className={`group border-b border-slate-100 dark:border-slate-800 last:border-0 ${off ? 'bg-red-50/60 dark:bg-red-500/5' : ''} ${s ? 'cursor-pointer hover:bg-slate-50 hover:dark:bg-slate-800/50 focus:outline-none focus-visible:bg-slate-50 focus-visible:dark:bg-slate-800/50' : ''}`}
                            >
                              <td className="px-2 py-1.5 text-slate-700 dark:text-slate-200">
                                {tl(r.label)}
                                {s && s.points.length > 1 && <span className="ml-1.5 whitespace-nowrap text-[11px] text-slate-400 dark:text-slate-500">{t('hist.count', { count: s.points.length })}</span>}
                              </td>
                              <td className={`px-2 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap ${off ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-slate-50'}`}>
                                {formatLabValue(r.value, locale)} <span className="font-normal text-xs text-slate-500">{r.unit}</span> {r.flag === 'high' ? '↑' : r.flag === 'low' ? '↓' : ''}
                              </td>
                              <td className="px-2 py-1.5 text-right text-xs tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400" title={t('hist.vsPrevious')}>
                                {delta ? `${up ? '+' : delta.change === 0 ? '' : '−'}${formatLabValue(Math.abs(delta.change!), locale)}` : ''}
                              </td>
                              <td className="px-2 py-1.5 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{r.refRange}</td>
                              <td className="pr-1 text-slate-300 dark:text-slate-600 group-hover:text-teal-600">{s && <ChevronRight size={14} />}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {doc.ai.prescribed && doc.ai.prescribed.length > 0 && (
                <>
                  <SectionTitle>{t('rec.prescribed')}</SectionTitle>
                  <ul className="space-y-2">
                    {doc.ai.prescribed.map((p, i) => {
                      const match = cabinetMatch(p.name);
                      return (
                        <li key={i} className="flex items-center gap-2 text-sm">
                          <div className="flex-1">
                            <div className="font-medium text-slate-800 dark:text-slate-100">{p.name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{[p.dose, p.frequency, p.durationDays && `${p.durationDays}d`].filter(Boolean).join(' · ')}</div>
                          </div>
                          {match ? (
                            <Link to={`/remedio/${match.id}`}>
                              <Chip tone="teal" icon={<Check size={11} />}>
                                {t('rec.inCabinet')}
                              </Chip>
                            </Link>
                          ) : (
                            <button
                              className={btnGhost}
                              onClick={() =>
                                mutate<{ medicine: { id: string } }>('POST', '/medicines', { name: p.name })
                                  .then((r) => navigate(`/remedio/${r.medicine.id}`))
                                  .catch(toastError)
                              }
                            >
                              <Plus size={14} /> {t('rec.addToCabinet')}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">{t(byCode ? 'rec.readByCode' : 'rec.notDiagnosis')}</p>
            </div>
          ) : (
            !doc.aiState && <div className={`${card} p-4 text-sm text-slate-500 dark:text-slate-400`}>{t('rec.noAi')}</div>
          )}

          <div className={`${card} p-5 grid grid-cols-2 gap-3`}>
            <div>
              <label className={label} htmlFor="doc-type">
                {t('doc.type')}
              </label>
              <select id="doc-type" value={doc.type} onChange={(e) => save('type', e.target.value)} className={input}>
                {DOC_TYPES.map((ty) => (
                  <option key={ty} value={ty}>
                    {t(`doc.${ty}` as StringKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="doc-person">
                {t('doc.person')}
              </label>
              <select id="doc-person" value={doc.personId} onChange={(e) => save('personId', e.target.value)} className={input}>
                {data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">{field('title', 'doc.titleField')}</div>
            {field('date', 'doc.date', 'date')}
            {field('followUpOn', 'rec.followUp', 'date')}
            {field('provider', 'doc.provider')}
            {field('doctor', 'doc.doctor')}
          </div>

          <button
            disabled={Boolean(doc.aiState)}
            onClick={() => (doc.ai ? setAskRead(true) : mutate('POST', `/documents/${doc.id}/read`).catch(toastError))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-violet-200 dark:border-violet-500/30 text-violet-700 dark:text-violet-300 bg-violet-50/60 dark:bg-violet-500/10 hover:bg-violet-100 hover:dark:bg-violet-500/20 disabled:opacity-60"
          >
            <Sparkles size={15} /> {doc.ai && !byCode ? t('det.refresh') : t('rec.readNow')}
          </button>
          {parsed && (
            <div className={`${card} p-4`}>
              <div className="flex flex-wrap items-center gap-2">
                <FileText size={18} className="text-slate-400" />
                <div className="flex-1 min-w-[160px]">
                  <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{t('rec.original')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{doc.files.map((f) => f.name).join(', ')}</div>
                </div>
                <button className={btnGhost} onClick={() => setShowFile((v) => !v)} aria-expanded={showFile}>
                  {showFile ? <ChevronUp size={15} /> : <ChevronDown size={15} />} {t(showFile ? 'rec.hideFile' : 'rec.showFile')}
                </button>
                <a href={documentFileUrl(doc.id, page)} target="_blank" rel="noreferrer" className={btnGhost}>
                  <ExternalLink size={14} /> {t('rec.openFile')}
                </a>
                <a href={documentFileUrl(doc.id, page, true)} className={btnGhost}>
                  <Download size={14} /> {t('rec.download')}
                </a>
              </div>
              {showFile && <div className="mt-3">
                <div className="space-y-2">
                  <div className={`${card} overflow-hidden bg-slate-100 dark:bg-slate-800`}>
                    {file?.mime === 'application/pdf' ? (
                      <iframe title={file.name} src={documentFileUrl(doc.id, page)} className="w-full h-[70vh]" />
                    ) : file ? (
                      <a href={documentFileUrl(doc.id, page)} target="_blank" rel="noreferrer">
                        <img src={documentFileUrl(doc.id, page)} alt={file.name} className="w-full" />
                      </a>
                    ) : null}
                  </div>
                  {doc.files.length > 1 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {doc.files.map((f, i) => (
                        <button key={f.storedAs} onClick={() => setPage(i)} className={`px-2.5 py-1 rounded-lg text-xs ${i === page ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                          {t('rec.page', { n: i + 1 })}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>}
            </div>
          )}
        </div>
      </div>

      <MeasureHistory series={history} currentDocId={doc.id} onClose={() => setHistory(null)} />
      <Confirm open={askRead} onClose={() => setAskRead(false)} onConfirm={() => mutate('POST', `/documents/${doc.id}/read`, byCode ? { ai: true } : undefined).catch(toastError)} title={t(byCode ? 'rec.readNow' : 'det.refresh')} body={t('rec.costOne')} confirmLabel={t(byCode ? 'rec.readNow' : 'det.refresh')} cancelLabel={t('common.cancel')} />
      <Confirm open={askDelete} onClose={() => setAskDelete(false)} onConfirm={remove} title={t('common.delete')} body={t('rec.deleteAsk')} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')} danger />
    </div>
  );
}
