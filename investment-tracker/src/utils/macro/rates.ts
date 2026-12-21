// Shared bits for the macro feeds (Brazil + US).

export interface RateChange {
  /** First day the new rate applied (ISO). */
  since: string;
  /** New minus previous rate, in percentage points (negative = cut). */
  delta: number;
}

/** A dated value, oldest first. */
export interface DatedValue {
  date: string; // ISO
  value: number;
}

/**
 * The latest value on or before `todayISO`, and when it last changed. Some
 * sources (the BCB's Selic target series) already publish the current rate for
 * days up to the next meeting, so future-dated rows are ignored.
 */
export function currentAndLastChange(series: DatedValue[], todayISO: string): { value: number; date: string; lastChange: RateChange | null } | null {
  const past = series.filter((p) => p.date <= todayISO);
  if (past.length === 0) return null;
  const latest = past[past.length - 1];
  for (let i = past.length - 1; i > 0; i--) {
    if (past[i].value !== past[i - 1].value) {
      return { value: latest.value, date: latest.date, lastChange: { since: past[i].date, delta: round2(past[i].value - past[i - 1].value) } };
    }
  }
  return { value: latest.value, date: latest.date, lastChange: null };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Real rate from a nominal rate and inflation, both in % a year (Fisher). */
export function realRate(nominalPct: number, inflationPct: number): number {
  return ((1 + nominalPct / 100) / (1 + inflationPct / 100) - 1) * 100;
}

export async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url, location.href).host}`);
  return res.json();
}

export async function getText(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url, location.href).host}`);
  return res.text();
}

/** Runs every loader; a failed one leaves its field undefined instead of failing the whole card. */
export async function settle<T>(p: Promise<T>, label: string): Promise<T | undefined> {
  try {
    return await p;
  } catch (e) {
    console.warn(`[Macro] ${label} failed`, e);
    return undefined;
  }
}
