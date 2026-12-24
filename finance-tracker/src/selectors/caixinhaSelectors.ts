import type { Caixinha, CaixinhaMovement, CreditCard, MonthlyEntry } from '../types';
import { normalizeName } from '../utils/normalizeName';
import { monthName } from '../utils/formatters';
import { t, getLang } from '../i18n';
import { refundedByEntry } from './refundSelectors';

/**
 * Caixinhas de fatura — see CLAUDE.md § Caixinhas. Pure functions, no store
 * imports (caixinhaStore imports this file).
 *
 * The model, in three sentences:
 * - A fatura is an account payment (`paysCardId`) whose *known* contents are the
 *   card's charges that land in it: parcelas, recurring charges, à vista purchases.
 * - Money guardado in a caixinha can be reserved for a purchase (its parcelas,
 *   one per fatura), a plan, or one fatura; that gives every fatura "tirar R$ X
 *   da caixinha".
 * - Guardar leaves the Resto of the month it happens, so the part of a fatura
 *   the caixinha holds is not counted again (`pendingCover`, then `payment`).
 */

export const CARD_PAYMENT_SUBCATEGORY_ID = 'sub-cartao-credito';

export interface CaixinhaTotals {
  deposited: number;
  withdrawn: number;
  paid: number;
  balance: number;
}

export function caixinhaTotals(c: Caixinha): CaixinhaTotals {
  let deposited = 0;
  let withdrawn = 0;
  let paid = 0;
  for (const m of c.movements) {
    if (m.type === 'deposit') deposited += m.amount;
    else if (m.type === 'withdrawal') withdrawn += m.amount;
    else paid += m.amount;
  }
  return { deposited, withdrawn, paid, balance: deposited - withdrawn - paid };
}

export const isOpen = (c: Caixinha) => !c.closedAt;

/** 'jan/27' */
export function shortMonthLabel(year: number, month: number): string {
  const name = getLang() === 'pt' ? monthName(month).toLowerCase() : monthName(month);
  return `${name}/${String(year).slice(-2)}`;
}

/** Default name for a new caixinha: "Caixinha Nubank". */
export function defaultCaixinhaName(card: CreditCard | undefined): string {
  return card ? t('caixinha.defaultNameCard', { card: card.name }) : t('caixinha.defaultName');
}

/** The month after (year, month). */
export function nextMonthOf(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export interface YM { year: number; month: number }
export const ymIndex = (y: number, m: number) => y * 12 + (m - 1);
const fromIndex = (i: number): YM => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
export const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
export function parseYm(key: string): YM {
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}
const isoOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(Math.min(28, Math.max(1, d))).padStart(2, '0')}`;

/** Lançamentos a caixinha can pay: money actually leaving the account, not card charges, legacy linked bills or avulsos. */
export function isPayableFromCaixinha(e: MonthlyEntry): boolean {
  return !e.creditCardId && !e.linkedCreditCardId && !e.isQuickExpense;
}

/**
 * The card whose fatura this lançamento pays: `paysCardId`, else a payable entry
 * named after the card that also says "fatura" or sits in Dívidas › Cartão de crédito.
 * The card's name has to end the lançamento's name: "Fatura Nubank Joyce" is
 * someone else's card that happens to be a Nubank too, not ours — read as ours,
 * faturaFollowsCharges raised it to our own card's charges.
 */
export function faturaCardOf(e: MonthlyEntry, cards: CreditCard[]): string | undefined {
  if (e.paysCardId) return e.paysCardId;
  if (!isPayableFromCaixinha(e)) return undefined;
  const name = normalizeName(e.name).replace(/[^a-z0-9]+$/, '');
  if (!name.includes('fatura') && e.subcategoryId !== CARD_PAYMENT_SUBCATEGORY_ID) return undefined;
  return cards.find((c) => {
    const card = normalizeName(c.name);
    return name === card || name.endsWith(` ${card}`);
  })?.id;
}

/**
 * The month whose fatura a purchase on `card` made on `dateISO` is paid in.
 * Closes on `closingDay` (a purchase after it goes to the next cycle); due on
 * `dueDay`, in the closing month when it comes after the closing day (Mercado
 * Pago: closes 12, due 14) or the month after otherwise (Nubank: closes 26,
 * due 4). Without a closing day: the following month.
 */
export function faturaMonthFor(card: CreditCard | undefined, dateISO: string): YM {
  const year = Number(dateISO.slice(0, 4));
  const month = Number(dateISO.slice(5, 7));
  const day = Number(dateISO.slice(8, 10));
  if (!card?.closingDay) return nextMonthOf(year, month);
  const closes = day <= card.closingDay ? { year, month } : nextMonthOf(year, month);
  const dueSameMonth = card.dueDay !== undefined && card.dueDay > card.closingDay;
  return dueSameMonth ? closes : nextMonthOf(closes.year, closes.month);
}

// ── What's in a fatura ──────────────────────────────────────────────────────

export type FaturaChargeKind = 'parcela' | 'recorrente' | 'compra' | 'outro' | 'estorno';

export interface FaturaCharge {
  entry: MonthlyEntry;
  kind: FaturaChargeKind;
  /** Negative for an estorno: the part of it credited in this fatura. */
  amount: number;
  /** Parcelas: which one, of how many. */
  installment?: { n: number; of: number };
}

/**
 * The fatura a card charge lands in. A parcela sits in its own month (that's
 * how parcelas are created: one per fatura). Anything else goes by the day it
 * was charged — paid date, else its due day, else the 1st — through the card's
 * closing day; without one, its own month.
 */
export function chargeFaturaMonth(e: MonthlyEntry, card: CreditCard | undefined): YM {
  if (e.installmentPlanId || !card?.closingDay) return { year: e.year, month: e.month };
  return faturaMonthFor(card, e.paidDate ?? isoOf(e.year, e.month, e.dueDayOfMonth ?? 1));
}

/** A card charge that a fatura actually carries (a parcelado purchase doesn't: its parcelas do). */
function isFaturaCharge(e: MonthlyEntry, cardId: string): boolean {
  return e.creditCardId === cardId && !e.linkedCreditCardId && !e.purchaseInstallmentPlanId;
}

function chargeKind(e: MonthlyEntry): FaturaChargeKind {
  if (e.installmentPlanId) return 'parcela';
  if (e.templateId) return 'recorrente';
  if (e.isQuickExpense) return 'compra';
  return 'outro';
}

function planOrder(entries: MonthlyEntry[]): Map<string, MonthlyEntry[]> {
  const byPlan = new Map<string, MonthlyEntry[]>();
  for (const e of entries) {
    if (!e.installmentPlanId) continue;
    const list = byPlan.get(e.installmentPlanId) ?? [];
    list.push(e);
    byPlan.set(e.installmentPlanId, list);
  }
  for (const list of byPlan.values()) list.sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month));
  return byPlan;
}

export interface CardRefunds {
  /** Fatura month (ymIndex) → the credits it gets, one per estorno. */
  credits: Map<number, FaturaCharge[]>;
  /** Parcela / à-vista purchase id → how much of it its own estorno cancels, in its own fatura. */
  covered: Map<string, number>;
  /** Estorno id → how much of it cancelled parcelas still to come. */
  cancelled: Map<string, number>;
}

const NO_REFUNDS: CardRefunds = { credits: new Map(), covered: new Map(), cancelled: new Map() };

/**
 * Which faturas a card's estornos are credited in. The first is the one open on the day
 * of the estorno. A parcelado purchase's parcelas still to come are cancelled first, each
 * in its own fatura; the rest (parcelas already paid, an à-vista purchase) is credit in
 * that first fatura and, when it is more than the fatura's charges, in the next ones.
 * What no known fatura can absorb stays as credit in the first.
 */
export function cardRefunds(cardId: string, entries: MonthlyEntry[], cards: CreditCard[]): CardRefunds {
  const refunds = entries.filter((e) => e.refundOf && isFaturaCharge(e, cardId));
  if (refunds.length === 0) return NO_REFUNDS;
  refunds.sort((a, b) => (a.paidDate ?? '').localeCompare(b.paidDate ?? '') || a.id.localeCompare(b.id));
  const card = cards.find((c) => c.id === cardId);
  const monthOf = (e: MonthlyEntry) => { const m = chargeFaturaMonth(e, card); return ymIndex(m.year, m.month); };
  const byId = new Map(entries.map((e) => [e.id, e]));
  const byPlan = planOrder(entries);

  // How much credit each fatura can take: its charges, or what was typed/paid when that is more.
  const room = new Map<number, number>();
  for (const e of entries) {
    if (e.refundOf || !isFaturaCharge(e, cardId)) continue;
    const i = monthOf(e);
    room.set(i, (room.get(i) ?? 0) + e.plannedAmount);
  }
  for (const f of cardFaturas(cardId, entries, cards)) {
    const i = ymIndex(f.year, f.month);
    const known = Math.max(0, (room.get(i) ?? 0) - (f.advanceCredits ?? []).reduce((s, c) => s + c.amount, 0));
    const auto = f.faturaAuto !== undefined && f.faturaAuto === f.plannedAmount;
    room.set(i, auto ? known : Math.max(known, f.actualAmount ?? f.plannedAmount));
  }

  const credits: CardRefunds['credits'] = new Map();
  const covered: CardRefunds['covered'] = new Map();
  const cancelled: CardRefunds['cancelled'] = new Map();
  for (const r of refunds) {
    let left = -r.plannedAmount;
    const first = monthOf(r);
    const credit = (i: number, amount: number) => {
      if (amount <= 0) return;
      left -= amount;
      room.set(i, (room.get(i) ?? 0) - amount);
      const list = credits.get(i) ?? [];
      credits.set(i, list);
      const mine = list.find((c) => c.entry.id === r.id);
      if (mine) mine.amount -= amount;
      else list.push({ entry: r, kind: 'estorno', amount: -amount });
    };
    const cancel = (e: MonthlyEntry) => {
      const amount = Math.min(left, e.plannedAmount - (covered.get(e.id) ?? 0));
      if (amount <= 0) return;
      covered.set(e.id, (covered.get(e.id) ?? 0) + amount);
      credit(monthOf(e), amount);
    };
    const purchase = byId.get(r.refundOf!);
    if (purchase?.purchaseInstallmentPlanId) {
      for (const p of byPlan.get(purchase.purchaseInstallmentPlanId) ?? []) if (monthOf(p) >= first) cancel(p);
      cancelled.set(r.id, -r.plannedAmount - left);
    } else if (purchase?.creditCardId === cardId && monthOf(purchase) === first) {
      cancel(purchase);
    }
    for (const i of [...room.keys()].filter((x) => x >= first).sort((a, b) => a - b)) credit(i, Math.min(left, room.get(i)!));
    credit(first, left);
  }
  return { credits, covered, cancelled };
}

/**
 * By purpose (`spendCounter`): parcela id → how much of it an estorno cancelled, and
 * estorno id → how much of it went into cancelling parcelas. The two sides are equal.
 */
export function cancelledByRefunds(entries: MonthlyEntry[], cards: CreditCard[]): Map<string, number> {
  const out = new Map<string, number>();
  const parcelas = new Set(entries.filter((e) => e.installmentPlanId).map((e) => e.id));
  for (const c of cards) {
    const { covered, cancelled } = cardRefunds(c.id, entries, cards);
    for (const [id, amount] of covered) if (parcelas.has(id)) out.set(id, amount);
    for (const [id, amount] of cancelled) out.set(id, amount);
  }
  return out;
}

/** cardRefunds' `covered` for every card at once. */
export function coveredByRefunds(entries: MonthlyEntry[], cards: CreditCard[]): Map<string, number> {
  return new Map(cards.flatMap((c) => [...cardRefunds(c.id, entries, cards).covered]));
}

/** Every known charge of `cardId`'s fatura of (year, month), biggest first. */
export function faturaCharges(cardId: string, year: number, month: number, entries: MonthlyEntry[], cards: CreditCard[]): FaturaCharge[] {
  const card = cards.find((c) => c.id === cardId);
  const target = ymIndex(year, month);
  const byPlan = planOrder(entries);
  const out: FaturaCharge[] = [];
  for (const e of entries) {
    if (e.refundOf || !isFaturaCharge(e, cardId)) continue;
    // Only nearby months can land here; skip the rest cheaply.
    const own = ymIndex(e.year, e.month);
    if (own < target - 2 || own > target) continue;
    const fm = chargeFaturaMonth(e, card);
    if (ymIndex(fm.year, fm.month) !== target) continue;
    const charge: FaturaCharge = { entry: e, kind: chargeKind(e), amount: e.plannedAmount };
    if (e.installmentPlanId) {
      const list = byPlan.get(e.installmentPlanId) ?? [];
      charge.installment = { n: list.indexOf(e) + 1, of: list.length };
    }
    out.push(charge);
  }
  out.push(...(cardRefunds(cardId, entries, cards).credits.get(target) ?? []));
  return out.sort((a, b) => b.amount - a.amount);
}

export const faturaKnownTotal = (charges: FaturaCharge[]) => charges.reduce((s, c) => s + c.amount, 0);

/**
 * Fatura payment id → how much of it the card's logged charges explain. By purpose
 * (`spendCounter`) those charges already count in their own categories, so the payment
 * counts only the rest. Two payments of one fatura share its charges, in list order.
 */
export function itemisedFaturas(entries: MonthlyEntry[], cards: CreditCard[]): Map<string, number> {
  const out = new Map<string, number>();
  if (cards.length === 0) return out;
  const byCard = new Map(cards.map((c) => [c.id, c]));
  const known = new Map<string, number>();
  for (const e of entries) {
    if (e.refundOf || !e.creditCardId || !isFaturaCharge(e, e.creditCardId)) continue;
    const fm = chargeFaturaMonth(e, byCard.get(e.creditCardId));
    const key = `${e.creditCardId}|${ymKey(fm.year, fm.month)}`;
    known.set(key, (known.get(key) ?? 0) + e.plannedAmount);
  }
  for (const c of cards) {
    for (const [i, list] of cardRefunds(c.id, entries, cards).credits) {
      const fm = fromIndex(i);
      const key = `${c.id}|${ymKey(fm.year, fm.month)}`;
      known.set(key, (known.get(key) ?? 0) + faturaKnownTotal(list));
    }
  }
  for (const e of entries) {
    const cardId = faturaCardOf(e, cards);
    if (!cardId) continue;
    const key = `${cardId}|${ymKey(e.year, e.month)}`;
    const left = known.get(key) ?? 0;
    const used = Math.min(left, Math.max(e.plannedAmount, e.actualAmount ?? 0));
    if (used <= 0) continue;
    out.set(e.id, used);
    known.set(key, left - used);
  }
  return out;
}

/** Every fatura payment of a card, oldest first. */
export function cardFaturas(cardId: string, entries: MonthlyEntry[], cards: CreditCard[]): MonthlyEntry[] {
  return entries
    .filter((e) => faturaCardOf(e, cards) === cardId)
    .sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month));
}

/** What's still owed on a fatura (planned − paid so far). */
/**
 * Paying a fatura above its plan "adiantado": which later faturas of the same card
 * the extra comes off — the unpaid ones after it, in order, each down to zero.
 * `left` is what no fatura lançada can absorb.
 */
export function advanceTargets(fatura: MonthlyEntry, cardId: string, extra: number, entries: MonthlyEntry[], cards: CreditCard[]): { targets: { entry: MonthlyEntry; amount: number }[]; left: number } {
  const from = ymIndex(fatura.year, fatura.month);
  const later = cardFaturas(cardId, entries, cards).filter((f) => f.id !== fatura.id && !f.isPaid && ymIndex(f.year, f.month) > from);
  const targets: { entry: MonthlyEntry; amount: number }[] = [];
  let left = extra;
  for (const f of later) {
    if (left <= 0) break;
    const amount = Math.min(left, owedOn(f));
    if (amount <= 0) continue;
    targets.push({ entry: f, amount });
    left -= amount;
  }
  return { targets, left };
}

export const owedOn = (e: MonthlyEntry) => (e.isPaid ? 0 : Math.max(0, e.plannedAmount - (e.actualAmount ?? 0)));

// ── Reservations ────────────────────────────────────────────────────────────

export interface ReservationSlice {
  year: number;
  month: number;
  amount: number;
  /** "3/10", "à vista", "fatura", or the lançamento's name */
  label: string;
  /** Set when reserved for one planned lançamento rather than a card's fatura. */
  entryId?: string;
}

export interface Reservation {
  movement: CaixinhaMovement;
  cardId: string | undefined;
  kind: 'purchase' | 'plan' | 'fatura' | 'entries';
  title: string;
  slices: ReservationSlice[];
  /** Reserved but with no fatura to go to (fewer parcelas left than money): counts as livre. */
  unallocated: number;
  /** The purchase/plan it pointed at is gone: the money is livre now. */
  orphan: boolean;
}

interface Ctx {
  byId: Map<string, MonthlyEntry>;
  byPlan: Map<string, MonthlyEntry[]>;
  cards: CreditCard[];
  /** What estornos cancel of each parcela / purchase: money reserved for that part is livre again. */
  covered: Map<string, number>;
}

export function reservationContext(entries: MonthlyEntry[], cards: CreditCard[]): Ctx {
  return { byId: new Map(entries.map((e) => [e.id, e])), byPlan: planOrder(entries), cards, covered: coveredByRefunds(entries, cards) };
}

function allocate(amount: number, parcelas: Numbered[]): { slices: ReservationSlice[]; left: number } {
  const slices: ReservationSlice[] = [];
  let left = amount;
  for (const p of parcelas) {
    if (left <= 0) break;
    const take = Math.min(left, p.plannedAmount);
    if (take <= 0) continue;
    slices.push({ year: p.year, month: p.month, amount: take, label: `${p.n}/${p.of}` });
    left -= take;
  }
  return { slices, left };
}

type Numbered = MonthlyEntry & { n: number; of: number };
const numbered = (list: MonthlyEntry[]): Numbered[] => list.map((e, i) => ({ ...e, n: i + 1, of: list.length }));

/** How much was resgatado out of this guardado (withdrawals with `fromDepositId`). */
export function withdrawnFrom(c: Caixinha, depositId: string): number {
  return c.movements.reduce((s, m) => (m.type === 'withdrawal' && m.fromDepositId === depositId ? s + m.amount : s), 0);
}

/** What a deposit is reserved for, spread over the faturas it pays. null = livre. */
export function reservationOf(deposit: CaixinhaMovement, c: Caixinha, ctx: Ctx): Reservation | null {
  const r = rawReservationOf(deposit, c, ctx);
  return r && { ...r, slices: r.slices.filter((x) => x.amount > 0) };
}

function rawReservationOf(deposit: CaixinhaMovement, c: Caixinha, ctx: Ctx): Reservation | null {
  if (deposit.type !== 'deposit') return null;
  // Money resgatado out of it no longer waits for anything.
  const mv = { ...deposit, amount: Math.max(0, deposit.amount - withdrawnFrom(c, deposit.id)) };
  const base = { movement: deposit, unallocated: 0, orphan: false };
  const stillCharged = (e: MonthlyEntry) => Math.max(0, e.plannedAmount - (ctx.covered.get(e.id) ?? 0));
  const net = (list: Numbered[]) => list.map((p) => ({ ...p, plannedAmount: stillCharged(p) }));

  if (mv.forEntryIds?.length) {
    const list = mv.forEntryIds.map((id) => ctx.byId.get(id)).filter((e): e is MonthlyEntry => !!e);
    if (list.length === 0) return { ...base, cardId: undefined, kind: 'entries', title: mv.note ?? t('caixinha.entryDeleted'), slices: [], unallocated: mv.amount, orphan: true };
    const slices: ReservationSlice[] = [];
    let left = mv.amount;
    for (const e of list) {
      const take = Math.min(left, e.plannedAmount);
      if (take <= 0) continue;
      slices.push({ year: e.year, month: e.month, amount: take, label: e.name, entryId: e.id });
      left -= take;
    }
    return { ...base, cardId: undefined, kind: 'entries', title: list.map((e) => e.name).join(' + '), slices, unallocated: left };
  }

  if (mv.faturaYm) {
    const { year, month } = parseYm(mv.faturaYm);
    return { ...base, cardId: c.cardId, kind: 'fatura', title: t('caixinha.faturaOf', { month: shortMonthLabel(year, month) }),
      slices: [{ year, month, amount: mv.amount, label: t('caixinha.sliceFatura') }] };
  }

  if (mv.purchaseEntryId) {
    const purchase = ctx.byId.get(mv.purchaseEntryId);
    if (!purchase) return { ...base, cardId: c.cardId, kind: 'purchase', title: mv.note ?? t('caixinha.purchaseDeleted'), slices: [], unallocated: mv.amount, orphan: true };
    const cardId = purchase.creditCardId ?? c.cardId;
    const card = ctx.cards.find((x) => x.id === cardId);
    const planId = purchase.purchaseInstallmentPlanId;
    const parcelas = planId ? ctx.byPlan.get(planId) ?? [] : [];
    if (parcelas.length > 0) {
      // Guardado the day of the purchase: every parcela. Later: only the coming ones.
      let list = numbered(parcelas);
      if (mv.date !== purchase.paidDate) {
        const from = faturaMonthFor(card, mv.date);
        list = list.filter((p) => ymIndex(p.year, p.month) >= ymIndex(from.year, from.month));
      }
      const { slices, left } = allocate(mv.amount, net(list));
      return { ...base, cardId, kind: 'purchase', title: purchase.name, slices, unallocated: left };
    }
    const fm = purchase.creditCardId ? faturaMonthFor(card, purchase.paidDate ?? mv.date) : parseYm(ymKey(purchase.year, purchase.month));
    const amount = ctx.covered.has(purchase.id) ? Math.min(mv.amount, stillCharged(purchase)) : mv.amount;
    return { ...base, cardId, kind: 'purchase', title: purchase.name,
      slices: [{ ...fm, amount, label: t('caixinha.sliceAvista') }], unallocated: mv.amount - amount };
  }

  if (mv.installmentPlanId) {
    const parcelas = ctx.byPlan.get(mv.installmentPlanId) ?? [];
    if (parcelas.length === 0) return { ...base, cardId: c.cardId, kind: 'plan', title: mv.note ?? t('caixinha.planDeleted'), slices: [], unallocated: mv.amount, orphan: true };
    const cardId = parcelas[0].creditCardId ?? c.cardId;
    const from = faturaMonthFor(ctx.cards.find((x) => x.id === cardId), mv.date);
    const list = numbered(parcelas).filter((p) => ymIndex(p.year, p.month) >= ymIndex(from.year, from.month));
    const { slices, left } = allocate(mv.amount, net(list));
    return { ...base, cardId, kind: 'plan', title: parcelas[0].name, slices, unallocated: left };
  }
  return null;
}

export function caixinhaReservations(c: Caixinha, ctx: Ctx): Reservation[] {
  return c.movements.map((m) => reservationOf(m, c, ctx)).filter((r): r is Reservation => r !== null);
}

// ── The walk: what each fatura takes from each caixinha ─────────────────────

export interface Take {
  caixinhaId: string;
  /** Set for a card's fatura; undefined for a planned lançamento. */
  cardId?: string;
  year: number;
  month: number;
  /** To take out of the caixinha for this fatura. */
  amount: number;
  /** The unpaid fatura it goes to, if one exists (it may not be generated yet). */
  fatura?: MonthlyEntry;
  /** The lançamento to pay with it: the fatura, or the planned lançamento it was reserved for. */
  entry?: MonthlyEntry;
  /** The reserved slices due in this fatura (the "why"); may sum to less when it includes catch-up. */
  slices: (ReservationSlice & { title: string })[];
}

export interface CaixinhaPlan {
  /** Every caixinha's coming withdrawals, by caixinha id, oldest first. */
  takes: Map<string, Take[]>;
  /** Unpaid fatura / planned lançamento id → what each caixinha already holds for it. */
  coverByEntry: Map<string, { total: number; byCaixinha: Map<string, number> }>;
  /** Caixinha id → money reserved and not yet used (≤ balance). */
  reserved: Map<string, number>;
  reservations: Map<string, Reservation[]>;
}

/**
 * Walks each caixinha's reservations month by month, per card. A pool fills
 * with the slices due that month and drains with what the caixinha already paid
 * that card's fatura; an unpaid fatura takes from the pool up to what's still
 * owed on it. Whatever a paid-from-the-account fatura didn't take carries to the
 * next one, so reserved money is never lost track of. Caixinhas are walked in
 * order, each covering what the earlier ones left owed; nothing covers more
 * than the caixinha's balance.
 */
export function caixinhaPlan(
  caixinhas: Caixinha[],
  entries: MonthlyEntry[],
  cards: CreditCard[],
  today: YM,
): CaixinhaPlan {
  const ctx = reservationContext(entries, cards);
  const takes = new Map<string, Take[]>();
  const coverByEntry: CaixinhaPlan['coverByEntry'] = new Map();
  const reserved = new Map<string, number>();
  const reservations = new Map<string, Reservation[]>();
  const owedLeft = new Map<string, number>();
  const faturasByCard = new Map<string, MonthlyEntry[]>();
  const faturasOf = (cardId: string) => {
    let list = faturasByCard.get(cardId);
    if (!list) faturasByCard.set(cardId, (list = cardFaturas(cardId, entries, cards)));
    return list;
  };
  const todayIdx = ymIndex(today.year, today.month);

  for (const c of caixinhas) {
    const res = caixinhaReservations(c, ctx);
    reservations.set(c.id, res);
    if (c.closedAt) continue;
    let budget = caixinhaTotals(c).balance;
    const mine: Take[] = [];
    let held = 0;

    // Planned lançamentos first: money reserved for one specific bill. Paid from the
    // account instead, it is released (livre); paid from here, it is used.
    for (const r of res) {
      if (r.kind !== 'entries' || r.orphan) continue;
      for (const sl of r.slices) {
        const e = sl.entryId ? ctx.byId.get(sl.entryId) : undefined;
        if (!e || e.isPaid || budget <= 0) continue;
        const paidHere = c.movements.filter((m) => m.type === 'payment' && m.entryId === e.id).reduce((s, m) => s + m.amount, 0);
        const owed = owedLeft.get(e.id) ?? owedOn(e);
        const amount = Math.min(Math.max(0, sl.amount - paidHere), owed, budget);
        if (amount <= 0) continue;
        owedLeft.set(e.id, owed - amount);
        const cov = coverByEntry.get(e.id) ?? { total: 0, byCaixinha: new Map() };
        cov.total += amount;
        cov.byCaixinha.set(c.id, (cov.byCaixinha.get(c.id) ?? 0) + amount);
        coverByEntry.set(e.id, cov);
        budget -= amount;
        held += amount;
        mine.push({ caixinhaId: c.id, year: e.year, month: e.month, amount, entry: e, slices: [{ ...sl, title: e.name }] });
      }
    }

    const cardIds = new Set(res.filter((r) => !r.orphan && r.cardId).map((r) => r.cardId!));
    for (const cardId of cardIds) {
      const slicesAt = new Map<number, (ReservationSlice & { title: string })[]>();
      for (const r of res) {
        if (r.cardId !== cardId) continue;
        for (const s of r.slices) {
          const i = ymIndex(s.year, s.month);
          slicesAt.set(i, [...(slicesAt.get(i) ?? []), { ...s, title: r.title }]);
        }
      }
      const faturas = faturasOf(cardId);
      const paidAt = new Map<number, number>();
      for (const mv of c.movements) {
        if (mv.type !== 'payment' || !mv.entryId) continue;
        const f = ctx.byId.get(mv.entryId);
        if (!f || faturaCardOf(f, cards) !== cardId) continue;
        const i = ymIndex(f.year, f.month);
        paidAt.set(i, (paidAt.get(i) ?? 0) + mv.amount);
      }
      const idxs = [...slicesAt.keys(), ...paidAt.keys()];
      if (idxs.length === 0) continue;
      const first = Math.min(...idxs);
      const last = Math.max(...slicesAt.keys(), first, ...faturas.map((f) => ymIndex(f.year, f.month)));

      let pool = 0;
      for (let i = first; i <= last; i++) {
        pool += (slicesAt.get(i) ?? []).reduce((s, x) => s + x.amount, 0);
        pool = Math.max(0, pool - (paidAt.get(i) ?? 0));
        if (pool <= 0 || budget <= 0) continue;
        const fatura = faturas.find((f) => ymIndex(f.year, f.month) === i && !f.isPaid);
        const anyFatura = faturas.some((f) => ymIndex(f.year, f.month) === i);
        let amount = 0;
        if (fatura) {
          const owed = owedLeft.get(fatura.id) ?? owedOn(fatura);
          amount = Math.min(owed, pool, budget);
          if (amount > 0) {
            owedLeft.set(fatura.id, owed - amount);
            const cov = coverByEntry.get(fatura.id) ?? { total: 0, byCaixinha: new Map() };
            cov.total += amount;
            cov.byCaixinha.set(c.id, (cov.byCaixinha.get(c.id) ?? 0) + amount);
            coverByEntry.set(fatura.id, cov);
          }
        } else if (!anyFatura && i >= todayIdx) {
          // No fatura lançamento yet (month not opened): still show what goes there.
          amount = Math.min(pool, budget);
        }
        if (amount <= 0) continue;
        pool -= amount;
        budget -= amount;
        held += amount;
        const { year, month } = fromIndex(i);
        mine.push({ caixinhaId: c.id, cardId, year, month, amount, fatura, entry: fatura, slices: slicesAt.get(i) ?? [] });
      }
      // Reserved for faturas already paid from the account, with nothing after to take it.
      held += Math.min(pool, budget);
      budget -= Math.min(pool, budget);
    }
    takes.set(c.id, mine.sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month)));
    reserved.set(c.id, held);
  }
  return { takes, coverByEntry, reserved, reservations };
}

/** "Fatura de jan/27" or "Faxina · dez/26": what a take pays. */
export function takeTitle(tk: Take): string {
  if (tk.cardId || !tk.entry) return t('caixinha.faturaOf', { month: shortMonthLabel(tk.year, tk.month) });
  return `${tk.entry.name} · ${shortMonthLabel(tk.year, tk.month)}`;
}

/** Planned lançamentos money can be reserved for: unpaid, paid from the account, this month and the next two. */
export function reservableEntries(entries: MonthlyEntry[], today: YM): MonthlyEntry[] {
  const from = ymIndex(today.year, today.month);
  return entries
    .filter((e) => !e.isPaid && isPayableFromCaixinha(e) && !e.paysCardId && !e.isTaxPrediction)
    .filter((e) => { const i = ymIndex(e.year, e.month); return i >= from && i <= from + 2; })
    .sort((a, b) => ymIndex(a.year, a.month) - ymIndex(b.year, b.month) || a.name.localeCompare(b.name));
}

// ── Resto ───────────────────────────────────────────────────────────────────

const monthOfISO = (iso: string) => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) });
const flowKey = (y: number, m: number) => `${y}-${m}`;

export interface CaixinhaMonthFlow {
  /** Guardado this month (by movement date). */
  deposited: number;
  /** Resgatado back to the account this month. */
  withdrawn: number;
  /** Lançamentos of this month paid with caixinha money. */
  paidFromCaixinha: number;
  /** Unpaid faturas of this month a caixinha already holds the money for. */
  pendingCover: number;
  /**
   * What Resto subtracts for caixinhas this month (can be negative):
   * deposited − withdrawn − paidFromCaixinha − pendingCover.
   */
  net: number;
}

const EMPTY: CaixinhaMonthFlow = { deposited: 0, withdrawn: 0, paidFromCaixinha: 0, pendingCover: 0, net: 0 };

/**
 * Every month's caixinha flow at once, keyed 'YYYY-M'.
 *
 * - deposits/withdrawals land in the month of their date;
 * - a payment lands in the month of the lançamento it paid (that's where the
 *   fatura is counted), falling back to its own date if the entry is gone;
 * - an unpaid fatura's cover (`caixinhaPlan`) lands in the fatura's month — so
 *   next month's Resto already shows the reserved part as paid for.
 */
export function caixinhaFlowByMonth(
  caixinhas: Caixinha[],
  entries: MonthlyEntry[],
  cards: CreditCard[],
  plan: CaixinhaPlan = caixinhaPlan(caixinhas, entries, cards, monthOfISO(new Date().toISOString())),
): Map<string, CaixinhaMonthFlow> {
  const out = new Map<string, CaixinhaMonthFlow>();
  const at = (y: number, m: number) => {
    const k = flowKey(y, m);
    let f = out.get(k);
    if (!f) out.set(k, (f = { ...EMPTY }));
    return f;
  };
  const byId = new Map(entries.map((e) => [e.id, e]));

  for (const c of caixinhas) {
    for (const mv of c.movements) {
      if (mv.type === 'payment') {
        const e = mv.entryId ? byId.get(mv.entryId) : undefined;
        const { year, month } = e ?? monthOfISO(mv.date);
        at(year, month).paidFromCaixinha += mv.amount;
      } else {
        const { year, month } = monthOfISO(mv.date);
        if (mv.type === 'deposit') at(year, month).deposited += mv.amount;
        else at(year, month).withdrawn += mv.amount;
      }
    }
  }
  for (const [entryId, cov] of plan.coverByEntry) {
    const e = byId.get(entryId);
    if (e) at(e.year, e.month).pendingCover += cov.total;
  }
  for (const f of out.values()) f.net = f.deposited - f.withdrawn - f.paidFromCaixinha - f.pendingCover;
  return out;
}

export function flowFor(map: Map<string, CaixinhaMonthFlow>, year: number, month: number): CaixinhaMonthFlow {
  return map.get(flowKey(year, month)) ?? EMPTY;
}

// ── Helpers for the UI ──────────────────────────────────────────────────────

/** The open caixinha a purchase on `card` should be guardado in: the card's own, else one with no card. */
export function caixinhaForCard(caixinhas: Caixinha[], cardId: string | undefined): Caixinha | undefined {
  if (!cardId) return undefined;
  const open = caixinhas.filter(isOpen);
  return open.find((c) => c.cardId === cardId) ?? open.find((c) => !c.cardId);
}

/** The fatura a caixinha should pay next: its card's oldest unpaid one from last month on. */
export function nextFaturaFor(cardId: string, entries: MonthlyEntry[], cards: CreditCard[], today: YM): MonthlyEntry | undefined {
  const from = ymIndex(today.year, today.month) - 1;
  return cardFaturas(cardId, entries, cards).find((f) => !f.isPaid && ymIndex(f.year, f.month) >= from);
}

/** A card purchase/plan money can still be reserved for: its coming parcelas and how much of them is already reserved. */
export interface ReservableItem {
  key: string; // 'purchase:<id>' | 'plan:<id>'
  title: string;
  /** What is still to be paid on the card: coming parcelas, or the à-vista amount. */
  remaining: number;
  alreadyReserved: number;
  /** Coming parcelas; 1 for an à-vista purchase. */
  parcelas: number;
  monthly: number;
  /** An à-vista purchase: the whole amount lands on one fatura (`faturaYm`). */
  avista?: boolean;
  faturaYm?: string;
  /** '' for `noCard`. */
  cardId: string;
  /**
   * A recent avulso logged without a card (as débito/pix) — offered because it
   * was often really on a card. Reserving it first needs the card set on it.
   */
  noCard?: boolean;
  /** Purchase date (ISO), or the first parcela's month 'YYYY-MM-01' for a plan without one. */
  date: string;
  purchaseEntryId?: string;
  installmentPlanId?: string;
}

/**
 * Card purchases still to be paid on a fatura, newest first — what the Guardar
 * modal offers to reserve for. Parcelados with parcelas to come, and à-vista
 * avulsos whose fatura has not closed yet. With `cardId`, that card only.
 */
export function reservableItems(cardId: string | undefined, entries: MonthlyEntry[], cards: CreditCard[], caixinhas: Caixinha[], todayISO: string): ReservableItem[] {
  const fromOf = new Map<string, number>();
  const fromIdx = (id: string) => {
    let i = fromOf.get(id);
    if (i === undefined) {
      const f = faturaMonthFor(cards.find((c) => c.id === id), todayISO);
      fromOf.set(id, (i = ymIndex(f.year, f.month)));
    }
    return i;
  };
  const wanted = (id: string | undefined): id is string => !!id && (!cardId || id === cardId);
  const byPlan = planOrder(entries);
  const purchaseOfPlan = new Map(entries.filter((e) => e.purchaseInstallmentPlanId).map((e) => [e.purchaseInstallmentPlanId!, e]));
  const ctx = reservationContext(entries, cards);
  const reservedFor = new Map<string, number>();
  const refunded = refundedByEntry(entries);
  const stillCharged = (e: MonthlyEntry) => Math.max(0, e.plannedAmount - (ctx.covered.get(e.id) ?? 0));
  for (const c of caixinhas) {
    for (const r of caixinhaReservations(c, ctx)) {
      const k = r.movement.purchaseEntryId ? `purchase:${r.movement.purchaseEntryId}` : r.movement.installmentPlanId ? `plan:${r.movement.installmentPlanId}` : null;
      if (!k) continue;
      const from = r.cardId ? fromIdx(r.cardId) : -Infinity;
      const coming = r.slices.filter((s) => ymIndex(s.year, s.month) >= from).reduce((s, x) => s + x.amount, 0);
      reservedFor.set(k, (reservedFor.get(k) ?? 0) + coming);
    }
  }
  const out: ReservableItem[] = [];
  for (const [planId, list] of byPlan) {
    const card = list[0].creditCardId;
    if (!wanted(card)) continue;
    const coming = list.filter((p) => ymIndex(p.year, p.month) >= fromIdx(card) && stillCharged(p) > 0);
    if (coming.length === 0) continue;
    const purchase = purchaseOfPlan.get(planId);
    const key = purchase ? `purchase:${purchase.id}` : `plan:${planId}`;
    out.push({
      key,
      title: purchase?.name ?? list[0].name,
      remaining: coming.reduce((s, p) => s + stillCharged(p), 0),
      alreadyReserved: reservedFor.get(key) ?? 0,
      parcelas: coming.length,
      monthly: coming[0].plannedAmount,
      cardId: card,
      date: purchase?.paidDate ?? `${ymKey(list[0].year, list[0].month)}-01`,
      purchaseEntryId: purchase?.id,
      installmentPlanId: purchase ? undefined : planId,
    });
  }
  for (const e of entries) {
    if (!e.isQuickExpense || !wanted(e.creditCardId) || e.purchaseInstallmentPlanId || e.installmentPlanId || e.linkedCreditCardId) continue;
    const date = e.paidDate ?? `${ymKey(e.year, e.month)}-01`;
    const fm = faturaMonthFor(cards.find((c) => c.id === e.creditCardId), date);
    if (ymIndex(fm.year, fm.month) < fromIdx(e.creditCardId)) continue;
    const amount = (e.actualAmount || e.plannedAmount) - (ctx.covered.get(e.id) ?? 0);
    if (amount <= 0) continue;
    const key = `purchase:${e.id}`;
    out.push({
      key, title: e.name, remaining: amount, alreadyReserved: reservedFor.get(key) ?? 0, parcelas: 1, monthly: amount,
      avista: true, faturaYm: ymKey(fm.year, fm.month), cardId: e.creditCardId, date, purchaseEntryId: e.id,
    });
  }
  if (!cardId) {
    const since = new Date(`${todayISO}T12:00:00`);
    since.setDate(since.getDate() - NO_CARD_DAYS);
    const sinceISO = since.toISOString().slice(0, 10);
    for (const e of entries) {
      // Avulsos, and planned one-off purchases already paid (Purificador Xiaomi) — never a
      // recurring bill, a parcela, a fatura or a tax guia.
      const purchase = e.isQuickExpense || (e.isPaid && !e.templateId && !e.isTaxPrediction);
      if (!purchase || e.creditCardId || e.purchaseInstallmentPlanId || e.installmentPlanId || e.linkedCreditCardId || e.paysCardId) continue;
      const date = e.paidDate ?? `${ymKey(e.year, e.month)}-01`;
      if (date < sinceISO || date > todayISO) continue;
      const amount = (e.actualAmount || e.plannedAmount) - (refunded.get(e.id) ?? 0);
      if (amount <= 0) continue;
      out.push({
        key: `purchase:${e.id}`, title: e.name, remaining: amount, alreadyReserved: reservedFor.get(`purchase:${e.id}`) ?? 0,
        parcelas: 1, monthly: amount, avista: true, cardId: '', noCard: true, date, purchaseEntryId: e.id,
      });
    }
  }
  return out.sort((a, b) => Number(!!a.noCard) - Number(!!b.noCard) || b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/** How far back the picker offers avulsos logged without a card. */
export const NO_CARD_DAYS = 45;

const STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'as', 'os', 'para', 'pra', 'com', 'em', 'no', 'na', 'nos', 'nas', 'por', 'um', 'uma']);

/** The words of a search worth matching: accent/case-folded, without "de", "para"… */
export function queryWords(query: string): string[] {
  return normalizeName(query).split(/\s+/).filter((w) => w && !STOPWORDS.has(w));
}

/**
 * How many of `words` start a word of `fields` — prefix, not substring, so "remedio"
 * finds "remedios" but "ar" doesn't hit "cartão".
 */
export function queryScore(words: string[], ...fields: (string | undefined)[]): number {
  const tokens = normalizeName(fields.filter(Boolean).join(' ')).split(/[^a-z0-9]+/).filter(Boolean);
  return words.filter((w) => tokens.some((t) => t.startsWith(w))).length;
}

/** Every word of `query` (accent- and case-insensitive, stopwords ignored) appears in one of `fields`. */
export function matchesQuery(query: string, ...fields: (string | undefined)[]): boolean {
  const words = queryWords(query);
  return words.length === 0 || queryScore(words, ...fields) === words.length;
}

/**
 * Search a list: the items matching every word, in their order; if none does
 * ("purificador de ar xiaomi" for "Purificador Xiaomi"), the ones matching the
 * most words, best first.
 */
export function searchList<T>(query: string, list: T[], fields: (t: T) => (string | undefined)[]): { items: T[]; partial: boolean } {
  const words = queryWords(query);
  if (words.length === 0) return { items: list, partial: false };
  const scored = list.map((t, i) => ({ t, i, score: queryScore(words, ...fields(t)) }));
  const full = scored.filter((x) => x.score === words.length);
  if (full.length > 0) return { items: full.map((x) => x.t), partial: false };
  const some = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  return { items: some.map((x) => x.t), partial: some.length > 0 };
}

// ── Detail: how one deposit is paid out, piece by piece ─────────────────────

export type SliceStatus = 'paid' | 'account' | 'next' | 'pending';

export interface ScheduledSlice extends ReservationSlice {
  status: SliceStatus;
  /** The fatura (or planned lançamento) this piece goes to, once it exists. */
  target?: MonthlyEntry;
  /** Paid from this caixinha: how much and when. */
  paidAmount?: number;
  paidDate?: string;
}

/**
 * Each slice of a reservation with where it stands: `paid` (this caixinha paid
 * that fatura/lançamento), `account` (it was paid from the account, so the money
 * carries on to the next one), `next` (the first still to come) or `pending`.
 */
export function reservationSchedule(r: Reservation, c: Caixinha, entries: MonthlyEntry[], cards: CreditCard[]): ScheduledSlice[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const faturas = r.cardId ? cardFaturas(r.cardId, entries, cards) : [];
  const paidFromHere = new Map<string, { amount: number; date: string }>();
  for (const m of c.movements) {
    if (m.type !== 'payment' || !m.entryId) continue;
    const p = paidFromHere.get(m.entryId);
    paidFromHere.set(m.entryId, { amount: (p?.amount ?? 0) + m.amount, date: p && p.date > m.date ? p.date : m.date });
  }
  let nextGiven = false;
  return r.slices.map((s) => {
    const target = s.entryId ? byId.get(s.entryId) : faturas.find((f) => f.year === s.year && f.month === s.month);
    const paid = target ? paidFromHere.get(target.id) : undefined;
    let status: SliceStatus;
    if (paid) status = 'paid';
    else if (target?.isPaid) status = 'account';
    else if (!nextGiven) { status = 'next'; nextGiven = true; }
    else status = 'pending';
    return { ...s, status, target, paidAmount: paid?.amount, paidDate: paid?.date };
  });
}
