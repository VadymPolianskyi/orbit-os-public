// The AI card of an app: one-click reviews, a small chat, what is sent, what it cost.
// SHARED FILE: identical in every app that has src/ai/. Nothing here calls OpenAI on its
// own: opening the page only reads the last saved answer and the month's usage.
import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { t, getLang, locale } from '../i18n';
import { answerText, fetchLast, fetchStatus, runAi, type AiAnswer, type AiReview, type AiStatus, type AiTask, type ChatTurn } from './aiClient';
import { aiErrorText } from './errorText';
import { AiUsage } from './AiUsage';
import { InsightList } from './InsightList';

type Facts = () => object | Promise<object>;

interface Props {
  title: string;
  hint: string;
  reviews: { task: AiTask; label: string; facts: Facts }[];
  ask: { task: AiTask; facts: Facts; suggestions: string[] };
  /** Plain words for exactly what leaves this app when a button is pressed. */
  sends: string;
}

function Answer({ r }: { r: AiReview }) {
  return (
    <div>
      <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line break-words">{r.summary}</p>
      {r.points.length > 0 && (
        <div className="mt-2">
          <InsightList items={r.points.map((p, i) => ({ id: String(i), ...p }))} />
        </div>
      )}
    </div>
  );
}

export function AiPanel({ title, hint, reviews, ask, sends }: Props) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [active, setActive] = useState<AiTask>(reviews[0].task);
  const [answers, setAnswers] = useState<Partial<Record<AiTask, AiAnswer>>>({});
  const [unchanged, setUnchanged] = useState(false);
  const [busy, setBusy] = useState<AiTask | null>(null);
  const [error, setError] = useState('');
  const [chat, setChat] = useState<{ question: string; answer: AiReview }[]>([]);
  const [question, setQuestion] = useState('');
  const alive = useRef(true);
  const tasks = reviews.map((r) => r.task).join(',');

  useEffect(() => {
    alive.current = true;
    fetchStatus().then((s) => alive.current && setStatus(s), (e) => alive.current && setError(aiErrorText(e)));
    for (const task of tasks.split(',') as AiTask[]) {
      fetchLast(task, getLang()).then(
        // A review finished meanwhile is newer than the saved one.
        (a) => { if (a && alive.current) setAnswers((prev) => (prev[task] ? prev : { ...prev, [task]: a })); },
        () => { /* the status call above reports the same problem */ },
      );
    }
    return () => { alive.current = false; };
  }, [tasks]);

  async function run(task: AiTask, facts: Facts, extra: { question?: string; refresh?: boolean } = {}) {
    if (busy) return null;
    setBusy(task);
    setError('');
    setUnchanged(false);
    try {
      const history: ChatTurn[] = extra.question
        ? chat.flatMap((c) => [{ role: 'user' as const, text: c.question }, { role: 'assistant' as const, text: answerText(c.answer) }])
        : [];
      const res = await runAi({ task, facts: await facts(), lang: getLang(), history, ...extra });
      return alive.current ? res : null;
    } catch (e) {
      if (alive.current) setError(aiErrorText(e));
      return null;
    } finally {
      if (alive.current) {
        setBusy(null);
        fetchStatus().then((s) => alive.current && setStatus(s), () => { /* shown already */ });
      }
    }
  }

  async function review(task: AiTask, facts: Facts, refresh = false) {
    setActive(task);
    const res = await run(task, facts, { refresh });
    if (!res) return;
    setAnswers((prev) => ({ ...prev, [task]: res.answer }));
    setUnchanged(res.cached);
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const res = await run(ask.task, ask.facts, { question: q });
    if (!res) return;
    setChat((prev) => [...prev, { question: q, answer: res.answer.result }]);
    setQuestion('');
  }

  const off = status?.configured === false;
  const shown = answers[active];
  const current = reviews.find((r) => r.task === active) ?? reviews[0];

  return (
    <section className="bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-400/20 rounded-2xl shadow-sm p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
        <Sparkles size={16} className="text-violet-500 dark:text-violet-400" />
        {title}
      </h2>
      <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{hint}</p>

      <div className="flex flex-wrap gap-2 mt-4">
        {reviews.map((r) => (
          <button
            key={r.task}
            type="button"
            disabled={off || busy !== null}
            onClick={() => review(r.task, r.facts)}
            className="flex items-center gap-2 rounded-xl bg-violet-600 text-white px-4 py-2 text-sm font-medium hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {busy === r.task ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {r.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {reviews.length > 1 && reviews.filter((r) => answers[r.task]).length > 1 && (
        <div className="flex gap-1 mt-4 overflow-x-auto">
          {reviews.filter((r) => answers[r.task]).map((r) => (
            <button
              key={r.task}
              type="button"
              onClick={() => { setActive(r.task); setUnchanged(false); }}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium ${active === r.task ? 'bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300' : 'text-slate-400 dark:text-slate-500'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}

      {shown && (
        <div className="mt-4">
          <Answer r={shown.result} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-slate-400 dark:text-slate-500">
            <span>{t('ai.answeredAt', { when: new Date(shown.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</span>
            {unchanged && <span>{t('ai.unchanged')}</span>}
            {unchanged && (
              <button type="button" disabled={busy !== null} onClick={() => review(active, current.facts, true)} className="flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline">
                <RefreshCw size={12} /> {t('ai.again')}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
        {chat.map((c, i) => (
          <div key={i} className="mb-4">
            <p className="text-sm font-medium text-violet-700 dark:text-violet-300 mb-1 break-words">{c.question}</p>
            <Answer r={c.answer} />
          </div>
        ))}
        {chat.length === 0 && (
          <div className="flex gap-2 overflow-x-auto pb-2 mb-1">
            {ask.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={off || busy !== null}
                onClick={() => send(s)}
                className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs text-slate-500 dark:text-slate-400 hover:border-violet-300 hover:text-violet-600 dark:hover:text-violet-300 disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(question); }} className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={1000}
            disabled={off}
            placeholder={t('ai.askPlaceholder')}
            aria-label={t('ai.askPlaceholder')}
            className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={off || busy !== null || !question.trim()}
            aria-label={t('ai.send')}
            className="shrink-0 rounded-xl bg-violet-600 text-white px-3 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy === ask.task ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>

      <div className="mt-4 space-y-1">
        <AiUsage status={status} />
        <details className="text-xs text-slate-400 dark:text-slate-500">
          <summary className="cursor-pointer">{t('ai.whatIsSent')}</summary>
          <p className="mt-1">{sends} {t('ai.sentNote')}</p>
        </details>
      </div>
    </section>
  );
}
