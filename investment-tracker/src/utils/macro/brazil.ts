// i18n-ignore-file — API queries and source names.
// Brazil macro context for the B3 broker tab (XP): Selic, CDI, IPCA and the
// BCB's Focus market survey. Every source is a public BCB API with CORS, so
// this works without the dev server.
//   SGS series (api.bcb.gov.br): 432 Selic target · 4389 CDI annualised · 13522 IPCA 12-month
//   Focus (olinda.bcb.gov.br): median expectation per Copom meeting and per year
import { COPOM_MEETINGS, copomMeetingCode, nextMeeting, type Meeting } from './calendars';
import { currentAndLastChange, getJson, realRate, settle, type DatedValue, type RateChange } from './rates';

export interface BrazilMacro {
  selic?: { value: number; lastChange: RateChange | null };
  cdi?: { value: number; date: string };
  ipca12m?: { value: number; month: string }; // month = 'YYYY-MM'
  nextCopom: Meeting | null;
  /** Focus median for the Selic decided at the next meeting. */
  focusNextMeeting?: { median: number; surveyDate: string; respondents: number };
  /** Focus medians for year-end, keyed by year. */
  focusYear?: { year: string; ipca?: number; selic?: number }[];
  /** Selic over trailing IPCA, % a year. */
  realRate?: number;
}

const SGS = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs';
const FOCUS = 'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata';

/** "17/09/2026" → "2026-09-17" */
function brDateToISO(d: string): string {
  const [dd, mm, yyyy] = d.split('/');
  return `${yyyy}-${mm}-${dd}`;
}

/** SGS rows `[{data:"dd/mm/yyyy", valor:"13.75"}]` → oldest-first dated values. */
export function parseSgs(json: unknown): DatedValue[] {
  if (!Array.isArray(json)) return [];
  const out: DatedValue[] = [];
  for (const row of json as { data?: unknown; valor?: unknown }[]) {
    if (typeof row?.data !== 'string') continue;
    const value = Number(row.valor);
    if (!Number.isFinite(value)) continue;
    out.push({ date: brDateToISO(row.data), value });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Latest Focus row for one meeting code. */
export function parseFocusMeeting(json: unknown): BrazilMacro['focusNextMeeting'] {
  const row = (json as { value?: { Data?: string; Mediana?: number; numeroRespondentes?: number }[] })?.value?.[0];
  if (!row || typeof row.Mediana !== 'number' || !row.Data) return undefined;
  return { median: row.Mediana, surveyDate: row.Data, respondents: row.numeroRespondentes ?? 0 };
}

/** Focus annual rows (newest survey first) → the newest median per indicator and year. */
export function parseFocusAnnual(json: unknown, years: string[]): NonNullable<BrazilMacro['focusYear']> {
  const rows = (json as { value?: { Indicador?: string; DataReferencia?: string; Mediana?: number }[] })?.value ?? [];
  return years.map((year) => {
    const pick = (ind: string) => rows.find((r) => r.Indicador === ind && r.DataReferencia === year && typeof r.Mediana === 'number')?.Mediana;
    return { year, ipca: pick('IPCA'), selic: pick('Selic') };
  });
}

function isoToBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function shiftYears(iso: string, years: number): string {
  return `${Number(iso.slice(0, 4)) + years}${iso.slice(4)}`;
}

export async function fetchBrazilMacro(todayISO: string): Promise<BrazilMacro> {
  const next = nextMeeting(COPOM_MEETINGS, todayISO);
  const thisYear = todayISO.slice(0, 4);
  const nextYear = String(Number(thisYear) + 1);
  const odata = (entity: string, params: Record<string, string>) =>
    `${FOCUS}/${entity}?${Object.entries({ ...params, $format: 'json' }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;

  const [selicRows, cdiRows, ipcaRows, focusMeeting, focusAnnual] = await Promise.all([
    // A range, not `ultimos/N`: that endpoint caps N at 99 days, too short to find the last change.
    settle(getJson(`${SGS}.432/dados?formato=json&dataInicial=${isoToBr(shiftYears(todayISO, -2))}&dataFinal=${isoToBr(shiftYears(todayISO, 1))}`).then(parseSgs), 'Selic'),
    settle(getJson(`${SGS}.4389/dados/ultimos/1?formato=json`).then(parseSgs), 'CDI'),
    settle(getJson(`${SGS}.13522/dados/ultimos/1?formato=json`).then(parseSgs), 'IPCA'),
    next
      ? settle(
          getJson(odata('ExpectativasMercadoSelic', {
            $top: '1',
            $filter: `Reuniao eq '${copomMeetingCode(next)}' and baseCalculo eq 0`,
            $orderby: 'Data desc',
            $select: 'Data,Reuniao,Mediana,numeroRespondentes',
          })).then(parseFocusMeeting),
          'Focus Selic',
        )
      : Promise.resolve(undefined),
    settle(
      getJson(odata('ExpectativasMercadoAnuais', {
        $top: '16',
        $filter: `(Indicador eq 'IPCA' or Indicador eq 'Selic') and baseCalculo eq 0 and (DataReferencia eq '${thisYear}' or DataReferencia eq '${nextYear}')`,
        $orderby: 'Data desc',
        $select: 'Indicador,Data,DataReferencia,Mediana',
      })).then((json) => parseFocusAnnual(json, [thisYear, nextYear])),
      'Focus annual',
    ),
  ]);

  const selic = selicRows ? currentAndLastChange(selicRows, todayISO) : null;
  const cdi = cdiRows?.at(-1);
  const ipca = ipcaRows?.at(-1);
  return {
    selic: selic ? { value: selic.value, lastChange: selic.lastChange } : undefined,
    cdi: cdi ? { value: cdi.value, date: cdi.date } : undefined,
    ipca12m: ipca ? { value: ipca.value, month: ipca.date.slice(0, 7) } : undefined,
    nextCopom: next,
    focusNextMeeting: focusMeeting,
    focusYear: focusAnnual,
    realRate: selic && ipca ? realRate(selic.value, ipca.value) : undefined,
  };
}
