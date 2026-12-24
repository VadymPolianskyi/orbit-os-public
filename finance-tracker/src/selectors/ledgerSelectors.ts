import type { Caixinha, MonthlyEntry, MonthlySaving, SavingGoal } from '../types';
import { owedOn } from './caixinhaSelectors';
import { newestFirst } from '../utils/entryTime';
import { isWalletReturn } from './walletSelectors';

/**
 * The Extrato page: every money movement of the app in one list — gastos avulsos,
 * planned lançamentos (paid and still to pay), caixinha movements and Poupança
 * movements. Pure: the page filters and groups what this returns.
 */
export type LedgerKind = 'avulso' | 'planned' | 'caixinha' | 'savings';
/** Seen from the account: money out, money back in, or a move that pays a bill from a pot. */
export type LedgerFlow = 'out' | 'in' | 'neutral';

export interface LedgerRow {
  /** Unique across sources: `e:<id>`, `c:<caixinhaId>:<movementId>`, `s:<savingId>:<movementId>`. */
  key: string;
  kind: LedgerKind;
  flow: LedgerFlow;
  /** 'YYYY-MM-DD' — when it was paid/moved, or when it is due. */
  date: string;
  /** 'HH:MM' when known; only on what was already paid/moved. */
  time?: string;
  year: number;
  month: number;
  name: string;
  /** centavos, always ≥ 0; the direction is `flow`. */
  amount: number;
  status: 'paid' | 'pending';
  categoryId?: string;
  subcategoryId?: string;
  /** Charged to this card (a card purchase or parcela). */
  cardId?: string;
  addedBy?: string;
  comment?: string;
  entry?: MonthlyEntry;
  caixinhaId?: string;
  /** caixinha movement type, for the label. */
  movementType?: 'deposit' | 'withdrawal' | 'payment';
  goalId?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

function entryDate(e: MonthlyEntry): string {
  if (e.paidDate) return e.paidDate.slice(0, 10);
  const last = new Date(e.year, e.month, 0).getDate();
  return `${e.year}-${pad(e.month)}-${pad(Math.min(e.dueDayOfMonth ?? 1, last))}`;
}

export interface LedgerInput {
  entries: MonthlyEntry[];
  caixinhas: Caixinha[];
  savings: MonthlySaving[];
  goals: SavingGoal[];
}

export function buildLedger({ entries, caixinhas, savings, goals }: LedgerInput): LedgerRow[] {
  const rows: LedgerRow[] = [];
  // A parcelado purchase is listed once, as the purchase; its parcelas would repeat it.
  const purchasePlans = new Set(entries.map((e) => e.purchaseInstallmentPlanId).filter(Boolean));
  const byId = new Map(entries.map((e) => [e.id, e]));

  for (const e of entries) {
    if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) continue;
    // Spent from someone's wallet: never left the account (the transfer to them did).
    if (e.paidFromWallet) continue;
    const paidPart = e.actualAmount ?? 0;
    const paid = e.isPaid || paidPart > 0;
    const base = {
      kind: (e.isQuickExpense ? 'avulso' : 'planned') as LedgerKind,
      // An estorno, or money sent back from a wallet, is a positive amount flowing in, like every row here.
      flow: (e.refundOf || isWalletReturn(e) ? 'in' : 'out') as LedgerFlow,
      year: e.year, month: e.month, name: e.name,
      categoryId: e.categoryId, subcategoryId: e.subcategoryId, cardId: e.creditCardId,
      addedBy: e.addedBy, comment: e.comment, entry: e,
    };
    if (paid) {
      rows.push({ ...base, key: `e:${e.id}`, date: entryDate(e), time: e.paidDate ? e.paidTime : undefined, amount: Math.abs(e.isPaid ? (e.actualAmount ?? e.plannedAmount) : paidPart), status: 'paid' });
    }
    const owed = owedOn(e);
    if (!e.isPaid && owed > 0) {
      const last = new Date(e.year, e.month, 0).getDate();
      const due = `${e.year}-${pad(e.month)}-${pad(Math.min(e.dueDayOfMonth ?? last, last))}`;
      rows.push({ ...base, key: paid ? `e:${e.id}:rest` : `e:${e.id}`, date: due, amount: owed, status: 'pending' });
    }
  }

  for (const c of caixinhas) {
    for (const m of c.movements) {
      const [y, mo] = m.date.split('-').map(Number);
      const paidEntry = m.entryId ? byId.get(m.entryId) : undefined;
      rows.push({
        key: `c:${c.id}:${m.id}`,
        kind: 'caixinha',
        flow: m.type === 'deposit' ? 'out' : m.type === 'withdrawal' ? 'in' : 'neutral',
        date: m.date, time: m.time, year: y, month: mo,
        name: c.name,
        amount: m.amount,
        status: 'paid',
        comment: m.type === 'payment' ? paidEntry?.name ?? m.note : m.note,
        caixinhaId: c.id,
        movementType: m.type,
      });
    }
  }

  const goalName = new Map(goals.map((g) => [g.id, g.name]));
  for (const s of savings) {
    for (const m of s.movements ?? []) {
      const [y, mo] = m.date.split('-').map(Number);
      rows.push({
        key: `s:${s.id}:${m.id}`,
        kind: 'savings',
        flow: m.type === 'deposit' ? 'out' : 'in',
        date: m.date.slice(0, 10), time: m.time, year: y, month: mo,
        name: goalName.get(s.goalId) ?? '—',
        amount: m.amount,
        status: 'paid',
        comment: m.comment,
        goalId: s.goalId,
      });
    }
  }

  return newestFirst(rows, (r) => r);
}

export interface LedgerTotals {
  /** Spent from the account (paid lançamentos and avulsos; card charges count via their fatura). */
  spent: number;
  /** Still to pay. */
  pending: number;
  /** Net put aside in caixinhas + Poupança (deposits − withdrawals). */
  setAside: number;
}

export function ledgerTotals(rows: LedgerRow[]): LedgerTotals {
  const t: LedgerTotals = { spent: 0, pending: 0, setAside: 0 };
  for (const r of rows) {
    if (r.kind === 'avulso' || r.kind === 'planned') {
      // A card charge leaves the account through its fatura, which is a row of its own.
      if (r.cardId) continue;
      if (r.status === 'paid') t.spent += r.flow === 'in' ? -r.amount : r.amount;
      else t.pending += r.amount;
    } else if (r.flow === 'out') t.setAside += r.amount;
    else if (r.flow === 'in') t.setAside -= r.amount;
  }
  return t;
}

/** Rows grouped by day, newest first, with each day's money out (paid only). */
export function groupByDay(rows: LedgerRow[]): { date: string; rows: LedgerRow[]; out: number }[] {
  const out: { date: string; rows: LedgerRow[]; out: number }[] = [];
  for (const r of rows) {
    let g = out[out.length - 1];
    if (!g || g.date !== r.date) out.push((g = { date: r.date, rows: [], out: 0 }));
    g.rows.push(r);
    if (r.status === 'paid' && !r.cardId && (r.kind === 'avulso' || r.kind === 'planned')) g.out += r.flow === 'in' ? -r.amount : r.amount;
  }
  return out;
}

/**
 * The Extrato lists what was done: a planned lançamento shows up once it is paid (in part
 * or in full), never while it is only a plan. Plans live in Orçamento and Pagamentos.
 */
export function doneRows(rows: LedgerRow[]): LedgerRow[] {
  return rows.filter((r) => !(r.kind === 'planned' && r.status !== 'paid'));
}
