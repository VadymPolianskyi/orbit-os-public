import type { LabResult, LocalizedText, MedicalDocument, PersonId } from '../types';

export interface TrendPoint {
  date: string;
  value: number;
  docId: string;
  flag?: LabResult['flag'];
}

export interface LabSeries {
  analyteKey: string;
  label: LocalizedText;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  points: TrendPoint[]; // oldest first
}

/** Every numeric lab value of a person, grouped by analyte, oldest first. Series with ≥ 1 point. */
export function labSeries(documents: MedicalDocument[], personId: PersonId): LabSeries[] {
  const map = new Map<string, LabSeries>();
  for (const doc of documents) {
    if (doc.deletedAt || doc.personId !== personId || !doc.ai?.labResults) continue;
    const date = doc.date ?? doc.uploadedAt.slice(0, 10);
    for (const r of doc.ai.labResults) {
      if (typeof r.value !== 'number') continue;
      let s = map.get(r.analyteKey);
      if (!s) {
        s = { analyteKey: r.analyteKey, label: r.label, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, points: [] };
        map.set(r.analyteKey, s);
      }
      // the newest document's unit/range wins
      if (!s.points.length || date >= s.points[s.points.length - 1].date) {
        s.unit = r.unit ?? s.unit;
        s.refLow = r.refLow ?? s.refLow;
        s.refHigh = r.refHigh ?? s.refHigh;
      }
      s.points.push({ date, value: r.value, docId: doc.id, flag: r.flag });
    }
  }
  const out = [...map.values()];
  for (const s of out) s.points.sort((a, b) => a.date.localeCompare(b.date));
  // what needs attention first: latest value out of range, then series with history, then by name
  const off = (s: LabSeries) => (['high', 'low'].includes(s.points[s.points.length - 1].flag ?? '') ? 1 : 0);
  return out.sort((a, b) => off(b) - off(a) || Math.min(b.points.length, 2) - Math.min(a.points.length, 2) || a.analyteKey.localeCompare(b.analyteKey));
}

export function outOfRange(doc: MedicalDocument): number {
  return doc.ai?.labResults?.filter((r) => r.flag === 'low' || r.flag === 'high').length ?? 0;
}

/** A lab value in the reader's number format: 4320 → "4.320", 5.55 → "5,55" in pt-BR. */
export function formatLabValue(value: number | string, locale: string): string {
  return typeof value === 'number' ? value.toLocaleString(locale, { maximumFractionDigits: 3 }) : value;
}

export interface HistoryRow extends TrendPoint {
  /** Difference from the previous (older) value, and as a percentage of it. */
  change?: number;
  changePct?: number;
}

/** A measure's values newest first, each with its change since the exam before it. */
export function historyRows(series: LabSeries): HistoryRow[] {
  return series.points
    .map((p, i) => {
      const prev = series.points[i - 1];
      if (!prev) return { ...p };
      const change = round(p.value - prev.value);
      return { ...p, change, changePct: prev.value !== 0 ? Math.round(((p.value - prev.value) / Math.abs(prev.value)) * 100) : undefined };
    })
    .reverse();
}

/** The change a document's value made against the exam before it, if there was one. */
export function changeInDoc(series: LabSeries | undefined, docId: string): HistoryRow | undefined {
  const row = series && historyRows(series).find((r) => r.docId === docId);
  return row?.change != null ? row : undefined;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
