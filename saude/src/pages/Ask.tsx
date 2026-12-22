import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, ChevronRight, Clock3, Loader2, Phone, Send, ShieldCheck, Stethoscope } from 'lucide-react';
import { fetchStatus, runAi, type AiStatus, type ChatTurn } from '../ai/aiClient';
import { AiUsage } from '../ai/AiUsage';
import { aiErrorText } from '../ai/errorText';
import { Chip, PageHeader, PersonSwitcher, Toggle } from '../components/shared/ui';
import { btnPrimary, card, input } from '../components/shared/styles';
import { formEmoji } from '../components/shared/uiHelpers';
import { useT } from '../i18n';
import { useCabinet } from '../store/cabinetStore';
import type { PersonId } from '../types';
import { ALL_SHARED, askFacts, checkSuggestions, readShare, writeShare, type AskShare, type HealthAnswer } from '../utils/askFacts';

interface Turn {
  question: string;
  answer: HealthAnswer;
}

const asText = (a: HealthAnswer) => [a.answer, a.askBack].filter(Boolean).join('\n');

function ShareToggles({ share, onChange }: { share: AskShare; onChange: (s: AskShare) => void }) {
  const { t } = useT();
  return (
    <div>
      <Toggle label={t('ask.share.medicines')} checked={share.medicines} onChange={(medicines) => onChange({ ...share, medicines })} />
      <Toggle label={t('ask.share.profile')} checked={share.profile} onChange={(profile) => onChange({ ...share, profile })} />
      <Toggle label={t('ask.share.exams')} checked={share.exams} onChange={(exams) => onChange({ ...share, exams })} />
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('ask.share.note')}</p>
    </div>
  );
}

function AnswerCard({ turn, personId }: { turn: Turn; personId: PersonId }) {
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const [now] = useState(() => new Date());
  const { answer } = turn;
  const emergency = answer.urgency === 'emergency';
  const medicines = checkSuggestions(answer, data, personId, now);
  return (
    <article className="space-y-3">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-teal-600 text-white px-4 py-2.5 text-sm break-words">{turn.question}</p>
      {emergency && (
        <div role="alert" className="rounded-2xl bg-red-600 text-white p-4">
          <p className="font-semibold">{t('ask.emergency')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href="tel:192" className="inline-flex items-center gap-2 rounded-xl bg-white text-red-700 font-semibold px-4 py-2 text-sm"><Phone size={15} /> {t('ask.callSamu')}</a>
            <a href="tel:188" className="inline-flex items-center gap-2 rounded-xl border border-white/60 px-4 py-2 text-sm font-medium"><Phone size={15} /> {t('ask.callCvv')}</a>
          </div>
        </div>
      )}
      <div className={`${card} p-4 sm:p-5 space-y-4`}>
        {answer.urgency === 'doctor' && <Chip tone="amber" icon={<Stethoscope size={11} />}>{t('ask.seeDoctor')}</Chip>}
        <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-line break-words">{answer.answer}</p>
        {medicines.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">{t('ask.fromCabinet')}</p>
            <ul className="space-y-2">
              {medicines.map(({ medicine, why, avoid, tooSoon }) => (
                <li key={medicine.id}>
                  <Link
                    to={`/remedio/${medicine.id}`}
                    className={`flex items-start gap-3 rounded-xl border p-3 transition ${avoid.length ? 'border-red-200 dark:border-red-500/40 bg-red-50/60 dark:bg-red-500/10' : 'border-slate-200 dark:border-slate-700 hover:border-teal-400'}`}
                  >
                    <span className="text-xl" aria-hidden>{formEmoji(medicine.info?.form)}</span>
                    <span className="flex-1 min-w-0 text-sm">
                      <span className="block font-medium text-slate-900 dark:text-slate-50">{medicine.name}</span>
                      {avoid.length > 0 ? (
                        <span className="block text-red-700 dark:text-red-300">
                          <span className="inline-flex items-center gap-1 font-semibold"><Ban size={13} /> {t('ask.dontTake')}</span> {avoid.map((r) => tl(r)).join(' ')}
                        </span>
                      ) : (
                        <span className="block text-slate-600 dark:text-slate-300">{why}</span>
                      )}
                      <span className="mt-1 flex flex-wrap gap-1">
                        {avoid.length === 0 && tooSoon && <Chip tone="amber" icon={<Clock3 size={11} />}>{t('ask.tooSoon')}</Chip>}
                        {medicine.info?.prescription !== 'otc' && <Chip tone="violet">{t('ask.prescription')}</Chip>}
                        {medicine.status !== 'verified' && <Chip tone="amber">{t('chip.unchecked')}</Chip>}
                      </span>
                    </span>
                    <ChevronRight size={16} className="self-center text-slate-300 dark:text-slate-600" />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t('ask.doseThere')}</p>
          </div>
        )}
        {!emergency && answer.seeDoctorIf.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('ask.seeDoctorIf')}</p>
            <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-200 space-y-0.5">
              {answer.seeDoctorIf.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </div>
        )}
        {!emergency && answer.askBack && <p className="text-sm font-medium text-teal-700 dark:text-teal-300">{answer.askBack}</p>}
      </div>
    </article>
  );
}

function Chat({ personId }: { personId: PersonId }) {
  const { t, lang } = useT();
  const data = useCabinet((s) => s.data)!;
  const [saved, setSaved] = useState(() => readShare(personId));
  const [share, setShare] = useState<AskShare>(saved ?? ALL_SHARED);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<AiStatus | null>(null);
  const alive = useRef(true);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    alive.current = true;
    fetchStatus().then((s) => alive.current && setStatus(s), (e) => alive.current && setError(aiErrorText(e)));
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [turns.length]);

  function keep(next: AskShare) {
    setShare(next);
    writeShare(personId, next);
    setSaved(next);
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    try {
      const history: ChatTurn[] = turns.flatMap((x) => [{ role: 'user' as const, text: x.question }, { role: 'assistant' as const, text: asText(x.answer) }]);
      const { answer } = await runAi<HealthAnswer>({ task: 'health.ask', facts: askFacts(data, personId, share, new Date()), question: q, history, lang });
      if (!alive.current) return;
      setTurns((prev) => [...prev, { question: q, answer: answer.result }]);
      setQuestion('');
      fetchStatus().then((s) => alive.current && setStatus(s), () => { /* the next question reports it */ });
    } catch (e) {
      if (alive.current) setError(aiErrorText(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  if (!saved) {
    return (
      <section className={`${card} p-5 max-w-xl`}>
        <h2 className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100"><ShieldCheck size={18} className="text-teal-600" /> {t('ask.consent.title')}</h2>
        <p className="mt-2 mb-3 text-sm text-slate-600 dark:text-slate-300">{t('ask.consent.text')}</p>
        <ShareToggles share={share} onChange={setShare} />
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => keep(share)}>{t('ask.consent.start')}</button>
      </section>
    );
  }

  const off = status?.configured === false;
  return (
    <div className="space-y-6">
      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {[t('ask.example1'), t('ask.example2'), t('ask.example3')].map((q) => (
            <button key={q} type="button" disabled={busy || off} onClick={() => setQuestion(q)} className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:border-teal-400 disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
      )}
      {turns.map((turn, i) => <AnswerCard key={i} turn={turn} personId={personId} />)}
      <div ref={end} />
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void send(question); }} className="flex items-end gap-2">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          maxLength={1000}
          disabled={off}
          placeholder={t('ask.placeholder')}
          aria-label={t('ask.placeholder')}
          className={`${input} resize-none`}
        />
        <button type="submit" disabled={busy || off || !question.trim()} aria-label={t('ai.send')} className={`${btnPrimary} h-12`}>
          {busy ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
        </button>
      </form>
      <details className={`${card} px-4 py-3`}>
        <summary className="cursor-pointer text-sm font-medium text-slate-600 dark:text-slate-300">{t('ai.whatIsSent')}</summary>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t('ask.consent.text')}</p>
        <ShareToggles share={share} onChange={keep} />
      </details>
      <AiUsage status={status} />
    </div>
  );
}

/** Perguntar: a health doubt answered with what the app knows. Not saved anywhere. */
export function Ask() {
  const { t } = useT();
  const personId = useCabinet((s) => s.data!.settings.activePersonId);
  return (
    <div className="max-w-3xl">
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600 mb-3">
        <ArrowLeft size={15} /> {t('nav.feel')}
      </Link>
      <PageHeader title={t('ask.title')} subtitle={t('ask.subtitle')} right={<PersonSwitcher />} />
      <p className="mb-5 flex items-center gap-2 rounded-xl border border-red-100 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
        <Phone size={15} className="flex-shrink-0" />
        <span>{t('ask.always')} <a href="tel:192" className="font-semibold underline">{t('ask.samu')}</a></span>
      </p>
      {/* Another person = another conversation: nothing carries over. */}
      <Chat key={personId} personId={personId} />
      <p className="mt-8 text-xs text-slate-400 dark:text-slate-500">{t('ask.disclaimer')}</p>
    </div>
  );
}
