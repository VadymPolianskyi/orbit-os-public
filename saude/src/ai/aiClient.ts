// Talks to ai-server (/__ai, port 8752), the only place with the OpenAI key.
// SHARED FILE: identical in every app that has src/ai/. Edit one and copy it to the others.
//
// Rule for callers: `runAi` costs money, so it is only ever called from a click.
// `fetchStatus` and `fetchLast` are free and may run when a page opens.
import type { Lang } from '../i18n/lang';

export type AiTask =
  | 'finance.review' | 'finance.ask'
  | 'invest.review' | 'invest.news' | 'invest.ask'
  | 'fitness.review' | 'fitness.ask'
  | 'health.ask';

export type PointKind = 'warning' | 'tip' | 'good' | 'info';
export interface AiReview {
  summary: string;
  points: { kind: PointKind; title: string; text: string }[];
}
export interface AiAnswer<T = AiReview> {
  result: T;
  at: string; // ISO
  costUsd: number;
}
export interface AiStatus {
  configured: boolean;
  model: string;
  budgetUsd: number;
  spentUsd: number;
  callsToday: number;
  dailyLimit: number;
}
export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const CODES = ['NOT_CONFIGURED', 'BUDGET', 'DAILY_LIMIT', 'INVALID_KEY', 'QUOTA', 'RATE', 'TIMEOUT', 'TRUNCATED', 'REFUSED', 'UPSTREAM', 'OFFLINE'] as const;
export type AiErrorCode = (typeof CODES)[number];

export class AiError extends Error {
  readonly code: AiErrorCode;
  constructor(code: AiErrorCode) {
    super(code);
    this.code = code;
  }
}

function headers(json: boolean): Record<string, string> {
  const out: Record<string, string> = json ? { 'content-type': 'application/json' } : {};
  if (import.meta.env.DEV) {
    // Same switch as the sync client: `?as=joyce` makes this tab act as Joyce.
    try {
      const as = localStorage.getItem('orbit-dev-user');
      if (as) out['X-Orbit-Dev-User'] = as;
    } catch {
      /* private mode */
    }
  }
  return out;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/__ai${path}`, body === undefined
      ? { headers: headers(false) }
      : { method: 'POST', headers: headers(true), body: JSON.stringify(body) });
  } catch {
    throw new AiError('OFFLINE');
  }
  const data = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (res.ok && data) return data;
  const code = CODES.find((c) => c === data?.error);
  // No code of ours: the proxy or a login page answered, so the server is not there.
  throw new AiError(code ?? (data ? 'UPSTREAM' : 'OFFLINE'));
}

export function fetchStatus(): Promise<AiStatus> {
  return call('/status');
}

/** The last saved review of this kind, or null. Free. */
export async function fetchLast(task: AiTask, lang: Lang): Promise<AiAnswer | null> {
  return (await call<{ answer: AiAnswer | null }>(`/last/${task}?lang=${lang}`)).answer;
}

export function runAi<T = AiReview>(req: {
  task: AiTask;
  facts: object;
  lang: Lang;
  question?: string;
  history?: ChatTurn[];
  /** Ask again even though nothing changed since the saved answer. */
  refresh?: boolean;
}): Promise<{ answer: AiAnswer<T>; cached: boolean }> {
  return call('/run', req);
}

/** An answer as plain text, to send back as context for the next question. */
export function answerText(r: AiReview): string {
  return [r.summary, ...r.points.map((p) => `- ${p.title}: ${p.text}`)].join('\n');
}
