import type {
  Category,
  CreditCard,
  MonthConfig,
  MonthlyEntry,
  MonthlySaving,
  SavingGoal,
  Subcategory,
  SyncedMonthSavings,
} from '../types';
import { categorySpend, entryKind, purchasePlanIds, type YearMonth } from './categorySpend';
import { itemisedFaturas } from './caixinhaSelectors';
import { walletRemainders } from './walletSelectors';
import { walletMonthActual } from './goalProgressSelectors';
import { quickExpenseEntries } from './quickExpenseSelectors';
import { normalizeName } from '../utils/normalizeName';
import { t } from '../i18n';

/*
 * Money flow — "where did the money go", as a tree that the Dashboard's Sankey,
 * waterfall and sunburst all draw from, so the three can never disagree.
 *
 *   inflows (Salário, Resgate da poupança, Faltou)
 *     → root (Entradas)
 *        → Poupança → each wallet
 *        → Gastos   → each category → subcategory → name
 *        → Sobra
 *
 * Spending is counted BY PURPOSE (`categorySpend`): a dinner paid by card lands
 * in Restaurantes, a card fatura counts 0 and a parcela of an already-counted
 * purchase counts 0. That is the honest answer to "what was the money for", but
 * it means Sobra here can differ from the Dashboard's Resto, which counts cash
 * that left the account (fatura paid, card charges skipped).
 *
 * The tree always balances: sum(inflows) = Poupança + Gastos + Sobra.
 */

// ── Periods ────────────────────────────────────────────────────────────────

export type FlowPeriod =
  | { kind: 'month'; year: number; month: number }
  | { kind: 'year'; year: number }
  | { kind: 'all' };

export type FlowBasis = 'real' | 'planned';

export function inPeriod(year: number, month: number, period: FlowPeriod): boolean {
  if (period.kind === 'all') return true;
  if (period.kind === 'year') return year === period.year;
  return year === period.year && month === period.month;
}

/** Every year that has a lançamento or a salary, ascending — the year picker's options. */
export function yearsWithData(entries: MonthlyEntry[], monthConfigs: MonthConfig[], today: YearMonth): number[] {
  const years = new Set<number>([today.year]);
  for (const e of entries) years.add(e.year);
  for (const c of monthConfigs) if (c.plannedSalary > 0 || (c.actualSalary ?? 0) > 0) years.add(c.year);
  return [...years].sort((a, b) => a - b);
}

export function periodLabel(period: FlowPeriod, monthName: (m: number) => string): string {
  if (period.kind === 'all') return t('flow.allTime');
  if (period.kind === 'year') return String(period.year);
  return `${monthName(period.month)} ${period.year}`;
}

// ── Tree ───────────────────────────────────────────────────────────────────

export type FlowKind =
  | 'income'
  | 'withdrawal'
  | 'deficit'
  | 'root'
  | 'savings'
  | 'wallet'
  | 'spending'
  | 'category'
  | 'subcategory'
  | 'name'
  | 'leftover'
  | 'other';

export interface FlowNode {
  id: string;
  label: string;
  value: number; // centavos, always > 0
  color: string;
  kind: FlowKind;
  categoryId?: string;
  children?: FlowNode[];
}

export interface FlowTotals {
  income: number;
  withdrawals: number;
  deficit: number;
  saved: number;
  spent: number;
  leftover: number;
}

export interface MoneyFlow {
  inflows: FlowNode[];
  root: FlowNode;
  totals: FlowTotals;
}

export const FLOW_COLORS = {
  income: '#10b981',
  withdrawal: '#f59e0b',
  deficit: '#f43f5e',
  root: '#10b981',
  savings: '#8b5cf6',
  spending: '#3b82f6',
  leftover: '#14b8a6',
  other: '#94a3b8',
  untracked: '#64748b',
} as const;

/** Children worth less than this share of their parent fold into one "Outras". */
export const FOLD_SHARE = 0.02;

export function foldSmall(children: FlowNode[], parentId: string, color: string, share = FOLD_SHARE): FlowNode[] {
  const total = children.reduce((s, c) => s + c.value, 0);
  const sorted = [...children].sort((a, b) => b.value - a.value);
  if (total <= 0) return sorted;
  const small = sorted.filter((c) => c.value / total < share);
  if (small.length < 2) return sorted;
  const big = sorted.filter((c) => c.value / total >= share);
  return [
    ...big,
    {
      id: `${parentId}/other`,
      label: t('flow.others', { n: small.length }),
      value: small.reduce((s, c) => s + c.value, 0),
      color,
      kind: 'other',
      children: small,
    },
  ];
}

export interface MoneyFlowInput {
  entries: MonthlyEntry[];
  monthConfigs: MonthConfig[];
  monthlySavings: MonthlySaving[];
  goals: SavingGoal[];
  syncedMonths: Record<string, SyncedMonthSavings>;
  categories: Category[];
  subcategories: Subcategory[];
  cards?: CreditCard[];
  /** "Não rastreado" per finished month (`ymKey` → centavos, monthSelectors.untrackedOf). Real basis only. */
  untrackedByMonth?: Map<string, number>;
}

const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

/** Net really saved per wallet in the period (sync for connected wallets, else the log). */
export function walletNetInPeriod(
  input: Pick<MoneyFlowInput, 'monthlySavings' | 'goals' | 'syncedMonths'>,
  period: FlowPeriod,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const goal of input.goals) {
    const months = new Map<string, { y: number; m: number }>();
    for (const s of input.monthlySavings) {
      if (s.goalId === goal.id && inPeriod(s.year, s.month, period)) months.set(ymKey(s.year, s.month), { y: s.year, m: s.month });
    }
    if ((goal.linkedWalletIds ?? []).length > 0) {
      for (const key of Object.keys(input.syncedMonths)) {
        const y = Number(key.slice(0, 4));
        const m = Number(key.slice(5, 7));
        if (inPeriod(y, m, period)) months.set(key, { y, m });
      }
    }
    let net = 0;
    for (const [key, { y, m }] of months) {
      const entry = input.monthlySavings.find((s) => s.goalId === goal.id && s.year === y && s.month === m);
      net += walletMonthActual(goal, entry, input.syncedMonths[key]).realized ?? 0;
    }
    if (net !== 0) out.set(goal.id, net);
  }
  return out;
}

/** Steps of one hue for siblings: alternately lighter / darker than `hex`. */
const SHADES = [0, 0.28, -0.22, 0.48, -0.38, 0.62];
export function shade(hex: string, i: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const k = SHADES[i % SHADES.length];
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k)));
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

interface SpendLine {
  categoryId: string;
  subcategoryId?: string;
  name: string;
  amount: number;
}

/**
 * Takes estornos (negative lines) off what they gave back: the same expense first, then its
 * subcategory, then the rest of its category. `excess` is what is left when the purchase was
 * in another period — money that came in, since a flow can't be negative.
 */
export function netRefunds(lines: SpendLine[]): { lines: SpendLine[]; excess: number } {
  const out = lines.filter((l) => l.amount > 0).map((l) => ({ ...l }));
  let excess = 0;
  for (const r of lines) {
    if (r.amount >= 0) continue;
    let left = -r.amount;
    const sameSub = (l: SpendLine) => (l.subcategoryId ?? '') === (r.subcategoryId ?? '');
    const sameName = (l: SpendLine) => normalizeName(l.name) === normalizeName(r.name);
    for (const matches of [(l: SpendLine) => sameSub(l) && sameName(l), sameSub, () => true]) {
      for (const l of out) {
        if (left <= 0) break;
        if (l.categoryId !== r.categoryId || !matches(l)) continue;
        const used = Math.min(left, l.amount);
        l.amount -= used;
        left -= used;
      }
    }
    excess += left;
  }
  return { lines: out.filter((l) => l.amount > 0), excess };
}

/** category → subcategory → name nodes from a flat list of spend lines. */
export function buildCategoryNodes(
  lines: SpendLine[],
  categories: Category[],
  subcategories: Subcategory[],
  parentId: string,
): FlowNode[] {
  type Sub = { value: number; names: Map<string, { label: string; value: number }> };
  const byCat = new Map<string, Map<string, Sub>>();
  for (const l of lines) {
    if (l.amount <= 0) continue;
    const subs = byCat.get(l.categoryId) ?? new Map<string, Sub>();
    byCat.set(l.categoryId, subs);
    const subKey = l.subcategoryId ?? '';
    const sub = subs.get(subKey) ?? { value: 0, names: new Map() };
    subs.set(subKey, sub);
    sub.value += l.amount;
    const nk = normalizeName(l.name) || '—';
    const n = sub.names.get(nk) ?? { label: l.name.trim() || '—', value: 0 };
    n.value += l.amount;
    sub.names.set(nk, n);
  }

  const nodes: FlowNode[] = [];
  for (const [catId, subs] of byCat) {
    const cat = categories.find((c) => c.id === catId);
    const color = cat?.color ?? FLOW_COLORS.other;
    const catNodeId = `${parentId}/c:${catId}`;
    const subNodes: FlowNode[] = [];
    const ordered = [...subs.entries()].sort((a, b) => b[1].value - a[1].value);
    for (const [i, [subId, sub]] of ordered.entries()) {
      const subColor = shade(color, i);
      const subNodeId = `${catNodeId}/s:${subId || 'none'}`;
      const subLabel = subId ? subcategories.find((s) => s.id === subId)?.name ?? t('flow.subcategory') : t('flow.noSubcategory');
      const names: FlowNode[] = [...sub.names.entries()].map(([nk, n]) => ({
        id: `${subNodeId}/n:${nk}`,
        label: n.label,
        value: n.value,
        color: subColor,
        kind: 'name' as const,
        categoryId: catId,
      }));
      subNodes.push({
        id: subNodeId,
        label: subLabel,
        value: sub.value,
        color: subColor,
        kind: 'subcategory',
        categoryId: catId,
        children: foldSmall(names, subNodeId, subColor),
      });
    }
    nodes.push({
      id: catNodeId,
      label: cat ? `${cat.icon ? `${cat.icon} ` : ''}${cat.name}` : t('flow.noCategory'),
      value: subNodes.reduce((s, n) => s + n.value, 0),
      color,
      kind: 'category',
      categoryId: catId,
      children: foldSmall(subNodes, catNodeId, color),
    });
  }
  return nodes.sort((a, b) => b.value - a.value);
}

/** What each lançamento contributes to its category's spend, for this basis. */
function spendLines(entries: MonthlyEntry[], period: FlowPeriod, basis: FlowBasis, today: YearMonth, cards: CreditCard[]): SpendLine[] {
  const plans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemised = itemisedFaturas(entries, cards);
  const lines: SpendLine[] = [];
  for (const e of entries) {
    if (!inPeriod(e.year, e.month, period)) continue;
    let amount: number;
    if (basis === 'real') {
      amount = categorySpend(e, plans, today, walletLeft, itemised);
    } else {
      const kind = entryKind(e, plans);
      amount = kind === 'planejado' || kind === 'cartao' ? Math.max(0, e.plannedAmount - (itemised.get(e.id) ?? 0)) : 0;
    }
    if (amount !== 0) lines.push({ categoryId: e.categoryId, subcategoryId: e.subcategoryId, name: e.name, amount });
  }
  return lines;
}

export function moneyFlow(input: MoneyFlowInput, period: FlowPeriod, basis: FlowBasis, today: YearMonth): MoneyFlow {
  // Income
  let income = 0;
  for (const c of input.monthConfigs) {
    if (!inPeriod(c.year, c.month, period)) continue;
    income += basis === 'real' ? c.actualSalary ?? 0 : c.plannedSalary;
  }

  // Savings, per wallet
  const walletNet = new Map<string, number>();
  if (basis === 'real') {
    for (const [id, v] of walletNetInPeriod(input, period)) walletNet.set(id, v);
  } else {
    for (const s of input.monthlySavings) {
      if (!inPeriod(s.year, s.month, period) || s.plannedAmount <= 0) continue;
      walletNet.set(s.goalId, (walletNet.get(s.goalId) ?? 0) + s.plannedAmount);
    }
  }
  const walletNodes: FlowNode[] = [];
  const withdrawalNodes: FlowNode[] = [];
  for (const [goalId, net] of walletNet) {
    const goal = input.goals.find((g) => g.id === goalId);
    const label = goal?.name ?? 'Carteira';
    const color = goal?.color ?? FLOW_COLORS.savings;
    if (net > 0) walletNodes.push({ id: `root/savings/w:${goalId}`, label, value: net, color, kind: 'wallet' });
    else withdrawalNodes.push({ id: `in/withdrawal:${goalId}`, label: t('flow.withdrawal', { label }), value: -net, color: FLOW_COLORS.withdrawal, kind: 'withdrawal' });
  }
  const saved = walletNodes.reduce((s, n) => s + n.value, 0);

  // Spending
  const spending = netRefunds(spendLines(input.entries, period, basis, today, input.cards ?? []));
  if (spending.excess > 0) withdrawalNodes.push({ id: 'in/refunds', label: t('refund.many'), value: spending.excess, color: FLOW_COLORS.withdrawal, kind: 'withdrawal' });
  const withdrawals = withdrawalNodes.reduce((s, n) => s + n.value, 0);
  const categoryNodes = buildCategoryNodes(
    spending.lines,
    input.categories,
    input.subcategories,
    'root/spending',
  );
  // "Não rastreado": what finished months left over that nobody logged. It comes out of
  // Sobra, never more than Sobra (spending here is by purpose, so it can differ from Resto).
  if (basis === 'real' && input.untrackedByMonth) {
    let untracked = 0;
    for (const [key, v] of input.untrackedByMonth) {
      const [y, m] = key.split('-').map(Number);
      if (inPeriod(y, m, period)) untracked += v;
    }
    const room = income + withdrawals - saved - categoryNodes.reduce((s, n) => s + n.value, 0);
    untracked = Math.min(untracked, Math.max(0, room));
    if (untracked > 0) {
      categoryNodes.push({ id: 'root/spending/c:untracked', label: t('flow.untracked'), value: untracked, color: FLOW_COLORS.untracked, kind: 'category' });
      categoryNodes.sort((a, b) => b.value - a.value);
    }
  }
  const spent = categoryNodes.reduce((s, n) => s + n.value, 0);

  // Balance
  let leftover = income + withdrawals - saved - spent;
  let deficit = 0;
  if (leftover < 0) { deficit = -leftover; leftover = 0; }

  const inflows: FlowNode[] = [];
  if (income > 0) inflows.push({ id: 'in/income', label: basis === 'real' ? t('flow.salaryReceived') : t('flow.salaryPlanned'), value: income, color: FLOW_COLORS.income, kind: 'income' });
  inflows.push(...withdrawalNodes.sort((a, b) => b.value - a.value));
  if (deficit > 0) inflows.push({ id: 'in/deficit', label: t('flow.deficitPrev'), value: deficit, color: FLOW_COLORS.deficit, kind: 'deficit' });

  const children: FlowNode[] = [];
  if (spent > 0) children.push({ id: 'root/spending', label: t('flow.spending'), value: spent, color: FLOW_COLORS.spending, kind: 'spending', children: foldSmall(categoryNodes, 'root/spending', FLOW_COLORS.other) });
  if (saved > 0) children.push({ id: 'root/savings', label: t('flow.savings'), value: saved, color: FLOW_COLORS.savings, kind: 'savings', children: walletNodes.sort((a, b) => b.value - a.value) });
  if (leftover > 0) children.push({ id: 'root/leftover', label: t('flow.leftover'), value: leftover, color: FLOW_COLORS.leftover, kind: 'leftover' });

  const total = income + withdrawals + deficit;
  return {
    inflows,
    root: { id: 'root', label: t('flow.inflows'), value: total, color: FLOW_COLORS.root, kind: 'root', children },
    totals: { income, withdrawals, deficit, saved, spent, leftover },
  };
}

/** Ad-hoc ("Registrar gasto") spending as a tree: Avulsos → categoria → subcategoria → nome. */
export function avulsoFlow(
  entries: MonthlyEntry[],
  categories: Category[],
  subcategories: Subcategory[],
  period: FlowPeriod,
  categoryId: string | null = null,
): FlowNode {
  const lines: SpendLine[] = quickExpenseEntries(entries)
    .filter((e) => inPeriod(e.year, e.month, period) && (!categoryId || e.categoryId === categoryId))
    .map((e) => ({ categoryId: e.categoryId, subcategoryId: e.subcategoryId, name: e.name, amount: e.actualAmount ?? e.plannedAmount }));
  const cats = buildCategoryNodes(netRefunds(lines).lines, categories, subcategories, 'avulsos');
  const value = cats.reduce((s, n) => s + n.value, 0);
  return { id: 'avulsos', label: t('flow.adhoc'), value, color: FLOW_COLORS.spending, kind: 'root', children: foldSmall(cats, 'avulsos', FLOW_COLORS.other) };
}

/** Finds a node by id anywhere under `node`. */
export function findNode(node: FlowNode, id: string): FlowNode | null {
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = findNode(c, id);
    if (hit) return hit;
  }
  return null;
}

// ── Waterfall ──────────────────────────────────────────────────────────────

export interface WaterfallStep {
  id: string;
  label: string;
  /** Bar spans [low, high] in centavos. */
  low: number;
  high: number;
  value: number;
  color: string;
  kind: 'start' | 'down' | 'end' | 'overshoot';
  categoryId?: string;
}

/** Entradas, then each top category and Poupança stepping down, ending at Sobra (or below zero). */
export function waterfallSteps(flow: MoneyFlow, maxCategories = 7): WaterfallStep[] {
  const available = flow.totals.income + flow.totals.withdrawals;
  const steps: WaterfallStep[] = [{ id: 'start', label: t('flow.inflows'), low: 0, high: available, value: available, color: FLOW_COLORS.income, kind: 'start' }];
  const spending = flow.root.children?.find((c) => c.kind === 'spending');
  const cats = [...(spending?.children ?? [])].sort((a, b) => b.value - a.value);
  const shown = cats.slice(0, maxCategories);
  const rest = cats.slice(maxCategories).reduce((s, c) => s + c.value, 0);
  let level = available;
  const down = (id: string, label: string, value: number, color: string, categoryId?: string) => {
    if (value <= 0) return;
    steps.push({ id, label, low: Math.min(level, level - value), high: Math.max(level, level - value), value, color, kind: 'down', categoryId });
    level -= value;
  };
  for (const c of shown) down(c.id, c.label, c.value, c.color, c.categoryId);
  if (rest > 0) down('rest', t('flow.othersPlain'), rest, FLOW_COLORS.other);
  down('savings', t('flow.savings'), flow.totals.saved, FLOW_COLORS.savings);
  if (level >= 0) steps.push({ id: 'end', label: t('flow.leftover'), low: 0, high: level, value: level, color: FLOW_COLORS.leftover, kind: 'end' });
  else steps.push({ id: 'end', label: t('flow.deficit'), low: level, high: 0, value: level, color: FLOW_COLORS.deficit, kind: 'overshoot' });
  return steps;
}

// ── Heatmap ────────────────────────────────────────────────────────────────

export interface HeatDay {
  date: string; // YYYY-MM-DD
  total: number;
  entries: MonthlyEntry[];
}

/** Avulso spend per calendar day, keyed by paid date (day 1 when unset). */
export function avulsoByDay(entries: MonthlyEntry[], period: FlowPeriod, categoryId: string | null = null): Map<string, HeatDay> {
  const out = new Map<string, HeatDay>();
  for (const e of quickExpenseEntries(entries)) {
    if (!inPeriod(e.year, e.month, period) || (categoryId && e.categoryId !== categoryId)) continue;
    const date = e.paidDate?.slice(0, 10) ?? `${ymKey(e.year, e.month)}-01`;
    const day = out.get(date) ?? { date, total: 0, entries: [] };
    day.total += e.actualAmount ?? e.plannedAmount;
    day.entries.push(e);
    out.set(date, day);
  }
  return out;
}
