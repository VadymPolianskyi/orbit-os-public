// i18n-ignore-file — source names.
// US macro context for the US broker tab (IBKR): the Fed's policy rate,
// Treasury yields, inflation and unemployment. All keyless and CORS-enabled:
//   NY Fed markets API — effective fed funds rate + the FOMC target range
//   US Treasury — daily par yield curve (CSV)
//   BLS public API v2 — CPI, core CPI, unemployment. Keyless use is capped at
//     25 requests a day per IP, which is why the hook caches this for hours.
import { FOMC_MEETINGS, nextMeeting, type Meeting } from './calendars';
import { currentAndLastChange, getJson, getText, realRate, round2, settle, type RateChange } from './rates';

export interface UsMacro {
  fedFunds?: { from: number; to: number; effective: number; date: string; lastChange: RateChange | null };
  nextFomc: Meeting | null;
  yields?: { date: string; m3: number; y2: number; y10: number; y10MonthAgo?: number };
  cpiYoY?: { value: number; month: string };
  coreCpiYoY?: { value: number; month: string };
  unemployment?: { value: number; month: string; prev?: number };
  /** Fed funds midpoint over trailing CPI, % a year. */
  realRate?: number;
}

interface EffrRow {
  effectiveDate?: string;
  percentRate?: number;
  targetRateFrom?: number;
  targetRateTo?: number;
}

/** NY Fed EFFR rows → current target range + when it last moved (by its upper bound). */
export function parseEffr(json: unknown, todayISO: string): UsMacro['fedFunds'] {
  const rows = ((json as { refRates?: EffrRow[] })?.refRates ?? [])
    .filter((r): r is Required<EffrRow> => typeof r.effectiveDate === 'string' && typeof r.targetRateTo === 'number' && typeof r.targetRateFrom === 'number')
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  const latest = rows.at(-1);
  if (!latest) return undefined;
  const range = currentAndLastChange(rows.map((r) => ({ date: r.effectiveDate, value: r.targetRateTo })), todayISO);
  return {
    from: latest.targetRateFrom,
    to: latest.targetRateTo,
    effective: latest.percentRate,
    date: latest.effectiveDate,
    lastChange: range?.lastChange ?? null,
  };
}

/** Treasury par yield curve CSV (newest row first) → 3M / 2Y / 10Y, plus the 10Y about a month earlier. */
export function parseTreasuryCsv(csv: string): UsMacro['yields'] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (!header) return undefined;
  const cols = header.split(',').map((c) => c.replace(/"/g, '').trim());
  const idx = (name: string) => cols.indexOf(name);
  const i3m = idx('3 Mo');
  const i2y = idx('2 Yr');
  const i10y = idx('10 Yr');
  if (i3m < 0 || i2y < 0 || i10y < 0) return undefined;
  const rows = lines
    .map((l) => l.split(','))
    .map((c) => {
      const [mm, dd, yyyy] = (c[0] ?? '').split('/');
      return { date: `${yyyy}-${mm}-${dd}`, m3: Number(c[i3m]), y2: Number(c[i2y]), y10: Number(c[i10y]) };
    })
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && [r.m3, r.y2, r.y10].every((n) => Number.isFinite(n) && n > 0))
    .sort((a, b) => b.date.localeCompare(a.date));
  const latest = rows[0];
  if (!latest) return undefined;
  // ~21 trading days back; whatever the CSV still has if it's early in the year.
  const monthAgo = rows[Math.min(21, rows.length - 1)];
  return { ...latest, y10MonthAgo: monthAgo !== latest ? monthAgo.y10 : undefined };
}

interface BlsPoint {
  year: string;
  period: string;
  value: string;
}

function blsMonthly(json: unknown): { month: string; value: number }[] {
  const data: BlsPoint[] = (json as { Results?: { series?: { data?: BlsPoint[] }[] } })?.Results?.series?.[0]?.data ?? [];
  return data
    .filter((p) => /^M(0[1-9]|1[0-2])$/.test(p.period) && Number.isFinite(Number(p.value)))
    .map((p) => ({ month: `${p.year}-${p.period.slice(1)}`, value: Number(p.value) }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

/** BLS index series → year-over-year % change for the latest month. */
export function parseBlsYoY(json: unknown): { value: number; month: string } | undefined {
  const points = blsMonthly(json);
  const latest = points[0];
  if (!latest) return undefined;
  const yearAgoMonth = `${Number(latest.month.slice(0, 4)) - 1}${latest.month.slice(4)}`;
  const base = points.find((p) => p.month === yearAgoMonth);
  if (!base || base.value <= 0) return undefined;
  return { value: round2((latest.value / base.value - 1) * 100), month: latest.month };
}

/** BLS rate series (e.g. unemployment %) → latest month, and the month before. */
export function parseBlsLevel(json: unknown): UsMacro['unemployment'] {
  const [latest, prev] = blsMonthly(json);
  return latest ? { value: latest.value, month: latest.month, prev: prev?.value } : undefined;
}

const BLS = 'https://api.bls.gov/publicAPI/v2/timeseries/data';
const treasuryCsv = (year: string) =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;

async function fetchYields(todayISO: string): Promise<UsMacro['yields']> {
  const year = todayISO.slice(0, 4);
  const current = parseTreasuryCsv(await getText(treasuryCsv(year)));
  // First days of January: this year's file is still empty.
  return current ?? parseTreasuryCsv(await getText(treasuryCsv(String(Number(year) - 1))));
}

export async function fetchUsMacro(todayISO: string): Promise<UsMacro> {
  const [fedFunds, yields, cpi, core, unemployment] = await Promise.all([
    settle(getJson('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/300.json').then((j) => parseEffr(j, todayISO)), 'Fed funds'),
    settle(fetchYields(todayISO), 'Treasury yields'),
    settle(getJson(`${BLS}/CUUR0000SA0`).then(parseBlsYoY), 'CPI'),
    settle(getJson(`${BLS}/CUUR0000SA0L1E`).then(parseBlsYoY), 'core CPI'),
    settle(getJson(`${BLS}/LNS14000000`).then(parseBlsLevel), 'unemployment'),
  ]);
  return {
    fedFunds,
    nextFomc: nextMeeting(FOMC_MEETINGS, todayISO),
    yields,
    cpiYoY: cpi,
    coreCpiYoY: core,
    unemployment,
    realRate: fedFunds && cpi ? realRate((fedFunds.from + fedFunds.to) / 2, cpi.value) : undefined,
  };
}
