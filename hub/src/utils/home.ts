import type { FinanceSummary, InvestmentSummary } from '../types';
import { locale, t } from '../i18n';

export function greeting(now: Date): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return t('hero.morning');
  if (h >= 12 && h < 18) return t('hero.afternoon');
  return t('hero.evening');
}

export function firstName(fullName: string | undefined): string | null {
  const w = fullName?.trim().split(/\s+/)[0];
  return w ? w : null;
}

/** The household's surname, from the signed-in person's full name ("Vadym Polianskyi" → "Polianskyi"). */
export function familyName(fullName: string | undefined): string | null {
  const words = fullName?.trim().split(/\s+/) ?? [];
  return words.length > 1 ? words[words.length - 1] : null;
}

export type FlowKind = 'category' | 'other' | 'savings' | 'caixinha' | 'left';

export interface FlowNode {
  id: string;
  label: string;
  value: number; // centavos, > 0
  color: string | null; // a category's own color; null → the chart picks by kind
  kind: FlowKind;
  /** Spending only: the part that was ad-hoc ("avulso"), drawn striped. The rest was planned. */
  unplanned?: number;
}

export interface MoneyFlow {
  /** Money actually in this month: salary received (+ what a caixinha paid for). */
  income: number;
  /** Part of `income` that came out of caixinhas, not salary. */
  fromCaixinha: number;
  /** Where it went: biggest categories (actually spent), the rest as "Outros", saved, caixinhas, still in the account. */
  nodes: FlowNode[];
  /** Sum of the nodes. */
  out: number;
  /** Spent and saved beyond what came in (0 when there's money left). */
  overspend: number;
  /** True when any category had ad-hoc spending, so the chart shows the striped legend. */
  hasUnplanned: boolean;
}

/**
 * The month's real money flow: what was received on one side, where it actually went on the
 * other — spending by category (planned and ad-hoc), money saved, money put into caixinhas,
 * and what is still in the account. Nothing planned or still expected is counted.
 */
export function moneyFlow(f: FinanceSummary, maxCategories = 6): MoneyFlow {
  const actual = f.received !== undefined;
  const cats = f.byCategory
    .map((c) => {
      const unplanned = actual ? c.spentUnplanned ?? 0 : 0;
      const value = actual ? (c.spentPlanned ?? c.paid) + unplanned : c.outflow ?? Math.max(c.planned, c.paid);
      return { ...c, value, unplanned };
    })
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
  const shown = cats.length > maxCategories + 1 ? cats.slice(0, maxCategories) : cats;
  const restCats = cats.slice(shown.length);
  const rest = restCats.reduce((s, c) => s + c.value, 0);
  const restUnplanned = restCats.reduce((s, c) => s + c.unplanned, 0);

  const nodes: FlowNode[] = shown.map((c) => ({ id: c.id, label: c.name, value: c.value, color: c.color || null, kind: 'category', unplanned: c.unplanned }));
  if (rest > 0) nodes.push({ id: 'other', label: t('flow.other'), value: rest, color: null, kind: 'other', unplanned: restUnplanned });

  if (!actual) {
    // Older Finança build: only the planned figures exist.
    if (f.savingsTotal > 0) nodes.push({ id: 'savings', label: t('flow.savings'), value: f.savingsTotal, color: null, kind: 'savings' });
    if (f.resto > 0) nodes.push({ id: 'left', label: t('flow.left'), value: f.resto, color: null, kind: 'left' });
    const out = nodes.reduce((s, n) => s + n.value, 0);
    const spentAndSaved = out - Math.max(f.resto, 0);
    return { income: f.salary, fromCaixinha: 0, nodes, out, overspend: Math.max(0, spentAndSaved - f.salary), hasUnplanned: false };
  }

  const caixinha = f.caixinhaNet ?? 0;
  const fromCaixinha = Math.max(0, -caixinha);
  const income = (f.received ?? 0) + fromCaixinha;
  const saved = f.savingsReal ?? 0;
  if (saved > 0) nodes.push({ id: 'savings', label: t('flow.savings'), value: saved, color: null, kind: 'savings' });
  if (caixinha > 0) nodes.push({ id: 'caixinha', label: t('flow.caixinhas'), value: caixinha, color: null, kind: 'caixinha' });
  const used = nodes.reduce((s, n) => s + n.value, 0);
  if (income - used > 0) nodes.push({ id: 'left', label: t('flow.inAccount'), value: income - used, color: null, kind: 'left' });
  const out = nodes.reduce((s, n) => s + n.value, 0);
  return { income, fromCaixinha, nodes, out, overspend: Math.max(0, used - income), hasUnplanned: cats.some((c) => c.unplanned > 0) };
}

/** How far into the month `now` is, 0..1 (day 1 at noon ≈ 0.02, last day ≈ 1). */
export function monthProgress(now: Date): number {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.min(1, (now.getDate() - 0.5) / days);
}

/**
 * The portfolio total to show. The live-priced total when Investments has one; when it only has its
 * cost-based estimate ('stored' — never priced live in that browser, which can be off by a lot for
 * crypto), the latest daily snapshot instead, which was live-priced when it was recorded.
 */
export function investedTotal(inv: InvestmentSummary): number {
  const last = inv.history[inv.history.length - 1];
  if (inv.valuation === 'stored' && last) return last.value;
  return inv.totalValue > 0 ? inv.totalValue : (last?.value ?? 0);
}

/** Portfolio change since the previous month's close, from the monthly history (null without two points). */
export function portfolioChange(inv: InvestmentSummary): { abs: number; pct: number } | null {
  const h = inv.history;
  if (h.length < 2) return null;
  const prev = h[h.length - 2].value;
  const current = investedTotal(inv);
  if (prev <= 0) return null;
  return { abs: current - prev, pct: (current - prev) / prev };
}

/** Short month name in the current language: "dez" / "Dec" (1-based month). */
export const monthShort = (month1: number) =>
  new Date(2000, (month1 - 1 + 12) % 12, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', '');

export function formatBRL(centavos: number, opts: { compact?: boolean } = {}): string {
  const reais = centavos / 100;
  if (opts.compact && Math.abs(reais) >= 1000) {
    return 'R$ ' + (reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  }
  return reais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: opts.compact ? 0 : 2 });
}

export function formatUSD(value: number, opts: { compact?: boolean } = {}): string {
  if (opts.compact && Math.abs(value) >= 1000) {
    return 'US$ ' + (value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  }
  return 'US$ ' + value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

/** Label y per row: at its node's middle, pushed apart so thin neighbours never overlap, kept inside [top, bottom]. */
export function spreadLabels(centers: number[], top: number, bottom: number, gap = 17): number[] {
  const ys = [...centers];
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + gap : top);
  for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - gap : bottom);
  return ys;
}
