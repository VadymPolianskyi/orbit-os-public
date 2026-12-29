// All monetary values stored as integer centavos (e.g. 150050 = R$1.500,50)

export interface Category {
  id: string;
  name: string;
  color: string;
  icon?: string;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  name: string;
}

export interface SpendingTemplate {
  id: string;
  categoryId: string;
  subcategoryId?: string;
  name: string;
  plannedAmount: number; // centavos — default / fallback amount
  monthlyAmounts?: Record<number, Record<number, number>>; // year → month(1-12) → centavos; overrides plannedAmount for that specific year+month only
  isRecurring: boolean;
  recurringMonths: number[]; // 1-12; empty = all months — the DEFAULT for years with no entry in recurringMonthsByYear
  recurringMonthsByYear?: Record<number, number[]>; // year → months(1-12), empty array = all months that year; overrides recurringMonths for that year only, same pattern as monthlyAmounts
  recurringYears: number[]; // specific years this template is active in; empty = every year
  skippedMonths?: Record<number, number[]>; // year → months(1-12) explicitly skipped (e.g. cancelled/not paid that month) — template stays recurring otherwise; auto-populated when you delete a generated entry so it doesn't come back
  dueDayOfMonth?: number;
  comment?: string;
  // Credit card fields
  creditCardId?: string;       // charges on this card when generating entries
  linkedCreditCardId?: string; // this template IS the bill for this credit card
  /** This is the account payment of that card's fatura (counts in Resto, unlike linkedCreditCardId). See CLAUDE.md § Caixinhas. */
  paysCardId?: string;
  // Paid in another currency (a debt owed in dollars): every generated entry
  // carries it, and PayModal asks for the foreign amount too. plannedAmount /
  // monthlyAmounts stay BRL — they're what the month's budget has to answer for.
  currency?: import('../utils/fxRates').ForeignCurrency;
  nativePlannedAmount?: number; // minor units of `currency` per month (US$1.000 = 100000)
  /** Charged to this card in another currency (ForeignWallet id): its entries are out of Resto and add to the card's debt once paid. */
  paidFromWallet?: string;
  /** Paid per lesson (personal trainer): the month's amount is counted from the people's weekdays × the rate. See selectors/lessonSelectors.ts. */
  lessons?: LessonSchedule;
  /** A payment made once or a few times (IPVA, cotas), not every month. Unset: guessed from its months (see isOneTimeTemplate). */
  oneTime?: boolean;
}

/** Who has lessons on which weekdays, at what price, and the months that went differently. */
export interface LessonSchedule {
  /** Price per lesson in centavos, from a month on ('YYYY-MM'); the latest `from` not after the month applies. */
  rates: { from: string; rate: number }[];
  /** weekdays: 0 = Sunday … 6 = Saturday. */
  people: { personId: string; name: string; weekdays: number[] }[];
  /** 'YYYY-MM' → lessons added (+) or skipped (−) per person that month, with why. */
  adjustments?: Record<string, { personId: string; delta: number; note?: string }[]>;
}

export interface MonthlyEntry {
  id: string;
  /** Person id of who added it (shared household data, see utils/addedBy.ts). Unset on generated entries. */
  addedBy?: string;
  year: number;
  month: number; // 1-12
  templateId?: string;
  installmentPlanId?: string; // links to InstallmentPlan
  categoryId: string;
  subcategoryId?: string;
  name: string;
  plannedAmount: number; // centavos
  actualAmount?: number; // centavos
  isPaid: boolean;
  paidDate?: string; // ISO date
  /** 'HH:MM' on `paidDate`. Unset when unknown: a past day, or logged before times were recorded. */
  paidTime?: string;
  dueDayOfMonth?: number;
  comment?: string;
  // Credit card fields
  creditCardId?: string;       // this purchase was charged to this credit card
  linkedCreditCardId?: string; // this entry IS the bill for this credit card
  /** This is the account payment of that card's fatura: counts in Resto like any bill, and shows the card's known charges when paid. */
  paysCardId?: string;
  /**
   * Paid adiantado: the part of this fatura's payment above its plan that goes to
   * later faturas of the same card, and how much to each. Each of those had its
   * `plannedAmount` lowered by that amount, recorded there as `advanceCredits`.
   */
  advancedTo?: { entryId: string; amount: number }[];
  /**
   * The amount the app last set on this fatura from its known charges (store/faturaFollowsCharges.ts).
   * While `plannedAmount` still equals it the bill keeps following its charges, up or down;
   * once someone types another amount, it only ever grows to cover new charges.
   */
  faturaAuto?: number;
  /** Discount on this fatura from earlier faturas paid adiantado (already taken off `plannedAmount`). */
  advanceCredits?: { fromEntryId: string; amount: number }[];
  // Logged after the fact via the "Registrar gasto" quick-entry flow (already
  // paid, no advance planning) — as opposed to something set up ahead of time.
  // Powers the recurring-pattern detector (see selectors/recurringSuggestions.ts).
  isQuickExpense?: boolean;
  /**
   * An estorno: money back from that purchase (its entry id). Always a paid avulso with
   * negative plannedAmount/actualAmount, dated the day of the return. See selectors/refundSelectors.ts.
   */
  refundOf?: string;
  /**
   * Money sent to a person's wallet (their own card/account), e.g. 'joyce'. An avulso:
   * it leaves the account like any other, so it counts in Resto. By purpose it counts
   * only the part not explained by that person's logged spends (selectors/walletSelectors.ts).
   * Negative plannedAmount/actualAmount = money they sent BACK to the account (isWalletReturn).
   */
  walletTransferTo?: string;
  /**
   * Spent by that person out of the money sent to them. Not from the account: like a
   * card charge it never counts in Resto, only by purpose in its own category.
   */
  paidFromWallet?: string;
  /** Interest the bank charged on a card in another currency (types/foreignWallet.ts). */
  cardInterest?: boolean;
  // A card purchase split into parcelas ("parcelado em 6x"): this entry is the
  // purchase itself — date and full amount, kept so Gastos avulsos still shows
  // when and on what the money went — and this is the InstallmentPlan that
  // bills it from the next month on. The plan's entries are the card charges;
  // this one is left out of the card's itemised total so nothing counts twice.
  // See store/cardPurchase.ts.
  purchaseInstallmentPlanId?: string;
  // A planned account payment (Ração, Faxina…) that was paid on a card instead,
  // à vista or in parcelas: `creditCardId` was set when it was paid (and
  // `purchaseInstallmentPlanId` for parcelas), so from then on it is a card
  // purchase like a "Registrar gasto" one. Un-paying it turns it back into an
  // account payment. See store/cardPurchase.ts payEntryOnCard.
  paidOnCard?: boolean;
  // Auto-generated by generateTaxEntries() — a predicted Simples Nacional /
  // Receita Federal amount, not yet a real bill. Only set at creation time;
  // editing/paying the entry afterward doesn't change it, so it just marks
  // "this number came from the prediction engine, not typed in by hand".
  isTaxPrediction?: boolean;
  // The amount the prediction engine last wrote into `plannedAmount`. It's what
  // lets generateTaxEntries() refresh a stale prediction (income or the rolling
  // rate changed since it was generated) without ever clobbering a number the
  // user corrected by hand: the two still match only while nobody has touched it.
  predictedAmount?: number;
  // Paid in another currency (see SpendingTemplate.currency). plannedAmount /
  // actualAmount stay BRL — the reais that left the account; these are the
  // foreign amounts that actually settled the bill, in minor units. A debt in
  // that currency (Debt.currency) counts nativePaidAmount, not the reais.
  currency?: import('../utils/fxRates').ForeignCurrency;
  nativePlannedAmount?: number;
  nativePaidAmount?: number;
}

/**
 * A savings wallet — one bucket you plan into month by month, and one column of
 * the Poupança grid ("carteira" in the UI). NOT a goal: a goal is a
 * `SavingsTarget` below, which groups wallets and adds the target amount. The
 * type name and the store's `goals`/`goalId` fields are historical (this used
 * to be both things at once) and are kept so existing data needs no key
 * rewrite — read "goal" as "savings wallet" everywhere outside SavingsTarget.
 */
export interface SavingGoal {
  id: string;
  name: string;
  color: string;
  /**
   * What the wallet actually holds. Undefined = BRL, like everything else in
   * this app. A foreign wallet (e.g. Wise in USD) stores its balance in this
   * currency and is shown converted at TODAY's rate, so the BRL figure tracks
   * the exchange rate instead of freezing at whatever it was on deposit day —
   * see § Savings wallets in another currency.
   */
  currency?: import('../utils/fxRates').WalletCurrency;
  // Investment-app wallets (e.g. a Nubank emergency-fund caixinha) that hold
  // this wallet's money, so what actually landed there can be read back
  // instead of re-typed. Several, because one bucket can span accounts.
  // Was a single `linkedWalletId` before savingsStore v2, which migrates it.
  linkedWalletIds?: string[];
  /**
   * Years in which this wallet's column is hidden from the Poupança grid —
   * "no plans for the car this year". View only: its rows still count everywhere.
   */
  hiddenYears?: number[];
}

/**
 * An actual goal: a target amount plus the savings wallets that count toward
 * it. Separate from `SavingGoal` on purpose — "R$50k" is a thing you're aiming
 * at, which several wallets can fund together, and which only exists once you
 * deliberately create one. Only these appear in "Progresso das metas".
 */
export interface SavingsTarget {
  id: string;
  name: string;
  color: string;
  targetAmount: number; // centavos — a goal without one isn't a goal
  /** Ids of the SavingGoal (savings wallet) rows whose money counts toward this. */
  walletIds: string[];
}

// One movement in or out of a savings goal — money set aside, or taken back
// out. Amount is always >= 0; the direction comes from `type`, same convention
// as investment-tracker's Transaction.
export interface SavingMovement {
  id: string;
  date: string; // ISO date
  time?: string; // 'HH:MM', unset when unknown
  /**
   * Centavos of BRL that actually left (or returned to) the account on this
   * date. Always BRL, even on a foreign wallet, and never recalculated later:
   * this is the real-world outflow the month's budget has to answer for, so
   * Resto, the CSV report and the hub card stay correct and frozen in time.
   */
  amount: number;
  type: 'deposit' | 'withdrawal';
  comment?: string;
  /**
   * Minor units of the wallet's own currency (US$1.000 → 100000). Set only on
   * a foreign wallet; it's what the wallet actually holds, and what gets
   * revalued at today's rate. Undefined on a BRL wallet, where `amount` is
   * already the native figure.
   */
  nativeAmount?: number;
  /** Reais per 1 unit on the day — provenance, and the fallback when no live rate loads. */
  rate?: number;
  /**
   * The reais really paid for one synced Investment transaction (its id), typed on that row
   * in SavingMovementsModal. Replaces Investment's rate estimate (walletMonthFlow); not listed
   * or counted in the hand-kept log.
   */
  forTxId?: string;
}

export interface MonthlySaving {
  id: string;
  year: number;
  month: number;
  goalId: string;
  plannedAmount: number; // centavos
  // A DERIVED net of `movements` once any exist (deposits minus withdrawals) —
  // kept in sync by addSavingMovement/deleteSavingMovement so every older
  // consumer of actualAmount (monthResto, hub summary, Insights, the CSV
  // report) keeps working unchanged. See MonthConfig.actualSalary above, which
  // relates to SalaryReceipt exactly the same way.
  actualAmount?: number;
  isPaid: boolean;
  comment?: string;
  // Itemized log of what actually moved. Absent/empty means nothing was
  // recorded movement-by-movement and actualAmount is whatever the ✓ toggle
  // snapshotted — the pre-existing quick path, still supported.
  movements?: SavingMovement[];
}

/** One place money actually landed in a given month, as reported by the Investment app. */
export interface SavedDestination {
  walletId: string;
  wallet: string;
  assetClass: string;
  depositsBRL: number; // centavos — money put in
  netBRL: number; // centavos — put in minus taken back out
  /** The Investment-app deposits/withdrawals behind the two figures above.
   * Optional: a copy synced before the payload carried them has none. */
  transactions?: SyncedTransaction[];
}

/** One deposit or withdrawal in the Investment app, as relayed by the sync. */
export interface SyncedTransaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  type: 'deposit' | 'withdrawal';
  amountBRL: number; // centavos, >= 0 — direction is `type`
  note?: string;
  /** Foreign-currency cash only: what actually moved, in minor units of
   * `currency`. `amountBRL` is then Investment's estimate at its own rate for
   * that date — the reais really paid live in this app's movement log. */
  currency?: string;
  nativeAmount?: number;
}

/** A wallet known to the Investment app — id + display name, synced alongside
 * SyncedMonthSavings so a SavingGoal can be linked to one (see
 * SavingGoal.linkedWalletId). */
export interface SyncedWallet {
  id: string;
  name: string;
}

/**
 * What was actually put aside in a month, synced from the Investment app's
 * deposits and withdrawals — the realised counterpart to the `MonthlySaving`
 * plan above. Read-only here: this app plans, the Investment app records where
 * the money went, and nothing needs re-typing in both places.
 *
 * Deliberately NOT folded into `MonthlySaving.actualAmount`: that field is
 * bound to the `isPaid` toggle (set from `plannedAmount` on tick, wiped on
 * untick, overwritten whenever a paid row's planned amount is edited), so a
 * synced figure stored there would be silently clobbered by ordinary editing.
 * It is also per-month rather than per-goal, because the Investment app tracks
 * wallets and asset classes and genuinely doesn't know which savings goal a
 * given deposit was meant for.
 */
export interface SyncedMonthSavings {
  month: string; // 'YYYY-MM'
  depositsBRL: number; // centavos
  withdrawalsBRL: number; // centavos
  netBRL: number; // centavos
  depositsUSD: number; // dollars, not cents — mirrors SalaryReceipt.amountUSD
  netUSD: number; // dollars
  byDestination: SavedDestination[];
}

// One deposit toward this month's salary — supports getting paid in installments
// (e.g. half on the 5th, half on the 20th) instead of a single lump sum.
export interface SalaryReceipt {
  id: string;
  date: string; // ISO date
  amountBRL: number; // centavos
  amountUSD?: number; // dollars — set only when synced to the Investment app
  rate?: number; // BRL per USD used for that USD assumption, for reference
  syncedToInvestment?: boolean;
}

/**
 * Money a wallet person earned on their own (clothes sold, her site…). It never touches the
 * account, so it never counts in Resto; it adds to what that person has (walletSummary.balance).
 */
export interface WalletEarning {
  id: string;
  person: string;
  date: string; // YYYY-MM-DD
  amount: number; // centavos
  /** Where it came from. */
  note: string;
  addedBy?: string;
}

export interface MonthConfig {
  year: number;
  month: number;
  plannedSalary: number; // centavos
  /**
   * Set when this month's expected salary was given in dollars: the US cents and the
   * BRL-per-USD rate (from the Investment app; missing until there is one) that
   * plannedSalary was worked out from. This month only. See utils/usdSalary.ts.
   */
  plannedSalaryUSD?: number;
  plannedRate?: number;
  // Legacy single-shot value from before partial receipts existed. Once
  // `receipts` is non-empty, this is kept in sync as their sum (centavos) —
  // every existing selector/UI that reads actualSalary keeps working unchanged.
  actualSalary?: number;
  receipts?: SalaryReceipt[];
  /**
   * The salary is in: what was received is all that comes this month, even when it is less
   * than planned. Nothing is "still expected" (monthResto.salaryStillExpected = 0).
   */
  salaryComplete?: boolean;
  /**
   * Of a finished month's positive Resto, how much really stayed in the account. The rest
   * is "Não rastreado" — money that went somewhere nobody logged (monthSelectors.untrackedOf).
   */
  keptLeftover?: number;
}

// A large debt or expense split into monthly installments
export interface InstallmentPlan {
  id: string;
  name: string;
  categoryId: string;
  subcategoryId?: string;
  totalAmount: number;      // total in centavos
  monthlyAmount: number;    // per installment in centavos
  startYear: number;
  startMonth: number;
  numberOfMonths: number;
  dueDayOfMonth?: number;   // day of month each installment is due
  color: string;
  comment?: string;
  creditCardId?: string;    // installments charged to this credit card
  purchaseEntryId?: string; // created from this "Registrar gasto" purchase (MonthlyEntry.purchaseInstallmentPlanId)
}

/**
 * A debt you're paying off — a *view* over lançamentos that already exist,
 * not a second place to record payments. You say how big it is and where the
 * payments come from (a subcategory like "Crédito Nubank", and/or installment
 * plans), and progress is whatever has actually been paid there. That covers
 * both fixed-term debts (Terreno, financiamento) and open-ended ones (rotativo
 * do cartão), which a plan-only model can't.
 */
export interface Debt {
  id: string;
  name: string;
  color: string;
  totalAmount: number; // minor units of `currency` (centavos when BRL) — the full size of the debt
  /** Owed in another currency: totalAmount/openingPaid are in it, and progress counts entries' nativePaidAmount. */
  currency?: 'USD' | 'EUR' | 'GBP';
  /** Payments source: every paid entry in this category (narrowed by subcategory when set). */
  categoryId?: string;
  subcategoryId?: string;
  /** Payments source: these installment plans' entries. */
  installmentPlanIds?: string[];
  /** Already paid off before any of it was tracked here, so progress doesn't start at zero wrongly. */
  openingPaid?: number; // same unit as totalAmount
  comment?: string;
}

// A credit card definition
export interface CreditCard {
  id: string;
  name: string;       // "Nubank", "Itaucard UA"
  color: string;
  lastFour?: string;  // last 4 digits (display only)
  dueDay?: number;    // day of month bill is due
  closingDay?: number; // day billing period closes
  creditLimit?: number; // limite do cartão, centavos
}

export type EntryStatus = 'paid' | 'overdue' | 'upcoming' | 'future';

/** How badly a shopping-list item is needed. Drives the stats weighting and the basket planner. */
export type ShoppingPriority = 'urgent' | 'need' | 'want';

/**
 * One thing on the household shopping list ("Lista de compras"). Never counted
 * in Resto or any money-out total: it's a list of intentions, and the real
 * spend lives in the lançamento it gets linked to once bought — see
 * § Lista de compras in CLAUDE.md.
 */
export interface ShoppingItem {
  id: string;
  name: string;
  categoryId: string;
  subcategoryId?: string;
  estimate: number; // centavos
  priority: ShoppingPriority;
  note?: string;
  link?: string; // product URL
  createdAt: string; // ISO date
  status: 'open' | 'bought' | 'dropped';
  boughtDate?: string; // ISO date
  /** What it really cost, frozen at purchase — survives the linked lançamento being deleted. */
  actualAmount?: number; // centavos
  /** The MonthlyEntry that paid for it. Several items may share one (one trip, one receipt). */
  linkedEntryId?: string;
}

/** What a vehicle cost was for. Fuel is a type too, so there's one timeline and one total. */
export type VehicleExpenseType =
  | 'revisao'
  | 'manutencao'
  | 'pecas'
  | 'pneus'
  | 'bateria'
  | 'combustivel'
  | 'ipva'
  | 'licenciamento'
  | 'seguro'
  | 'multa'
  | 'lavagem'
  | 'estacionamento'
  | 'pedagio'
  | 'acessorios'
  | 'outro';

/** What went in the tank. Stored values, never translated (labels in utils/fuelKinds.ts). */
export type FuelKind = 'comum' | 'aditivada' | 'premium' | 'etanol';

/** Garagem-only details for a budget lançamento shown in a vehicle (fuel km/L needs them). */
export interface BudgetEntryExtras {
  type?: VehicleExpenseType;
  odometer?: number;
  liters?: number;
  fullTank?: boolean;
  fuelKind?: FuelKind;
}

/**
 * A car or moto in the Garagem (`/garage`). Its own ledger, kept apart from
 * the budget — see § Garagem in CLAUDE.md.
 */
export interface Vehicle {
  id: string;
  name: string; // "HR-V"
  kind: 'car' | 'moto';
  make: string; // "Honda"
  model: string; // "HR-V"
  year: number;
  color: string; // hex, drives the illustration
  colorName?: string; // "Azul Cósmico"
  plate?: string;
  purchaseDate: string; // ISO date
  purchaseOdometer: number; // km
  sold?: boolean;
  soldDate?: string; // ISO date
  revisionEveryKm: number;
  revisionEveryMonths: number;
  /** Litres the tank holds; unset = the catalogue's figure (selectors/fuelTank.ts). */
  tankLiters?: number;
  /** "Atualizar km" readings, independent of any expense. */
  odometerLog: { date: string; km: number }[];
  /** What was paid for it, centavos. */
  purchasePrice?: number;
  salePrice?: number;
  /** First registration (emplacamento) — the car's age counts from here, not from purchase. */
  firstRegistration?: string;
  /** Key into utils/vehicleCatalog.ts (specs, maintenance plan, known issues). */
  catalogId?: string;
  /** Public FIPE API path: /carros/marcas/{brand}/modelos/{model}/anos/{year}. */
  fipe?: { brand: string; model: string; year: string; code?: string };
  /** IPVA: state and rate (SC = 0.02). */
  ipva?: { state: string; rate: number };
  /**
   * The budget category whose lançamentos ARE this vehicle's costs. They are read
   * live into the Garagem (never copied), so nothing is logged twice.
   */
  budgetCategoryId?: string;
  budgetExcludedSubcategoryIds?: string[];
  budgetExcludedEntryIds?: string[];
  budgetExtras?: Record<string, BudgetEntryExtras>;
}

export interface VehicleExpense {
  id: string;
  vehicleId: string;
  date: string; // ISO date (for a planned one: when it's expected)
  type: VehicleExpenseType;
  title: string;
  amount: number; // centavos; 0 = no price recorded
  odometer?: number; // km at the time
  liters?: number; // fuel only
  fullTank?: boolean; // fuel only — km/L is measured full tank to full tank
  fuelKind?: FuelKind; // fuel only — unset = not said
  note?: string;
  /** 'planned' = intended purchase (e.g. a new wheel); never counted until done. */
  status: 'done' | 'planned';
  /** Budget avulso created alongside it ("Também lançar no orçamento"). */
  linkedEntryId?: string;
  /** Set only on rows read live from the budget (selectors/vehicleBudgetFeed.ts) — never stored. */
  source?: 'budget';
}

/**
 * Caixinha de fatura — a pot (usually one per card) where money is set aside to
 * pay the card's faturas (see CLAUDE.md § Caixinhas). Every amount is BRL
 * centavos, always > 0; the direction is the movement's `type`.
 *
 * - `deposit`: guardado — left the account into the caixinha (counts in that
 *   month's Resto, by `date`). Optionally reserved for something: a card
 *   purchase (`purchaseEntryId` — its parcelas, one per fatura), an installment
 *   plan (`installmentPlanId`), one fatura (`faturaYm`), or planned lançamentos
 *   (`forEntryIds`). Unreserved = livre.
 * - `withdrawal`: resgatado — back to the account (gives that month's Resto back).
 * - `payment`: paid (part of) a lançamento — `entryId` — from the caixinha. Credited
 *   to the paid entry's month, so the fatura isn't counted a second time.
 */
export type CaixinhaMovementType = 'deposit' | 'withdrawal' | 'payment';

export interface CaixinhaMovement {
  id: string;
  type: CaixinhaMovementType;
  date: string; // 'YYYY-MM-DD'
  time?: string; // 'HH:MM', unset when unknown
  amount: number;
  note?: string;
  /** payment only: the lançamento paid with this money. */
  entryId?: string;
  /** Shared by the withdrawal + deposit pair of a move between two caixinhas. */
  transferId?: string;
  /** deposit: reserved for this card purchase (its parcelas, or itself à vista). */
  purchaseEntryId?: string;
  /** deposit: reserved for this installment plan's coming parcelas. */
  installmentPlanId?: string;
  /** deposit: reserved for the fatura of this month, 'YYYY-MM'. */
  faturaYm?: string;
  /** Reserved for these planned lançamentos (e.g. Faxina, Banho do Ozzy), in order. */
  forEntryIds?: string[];
  /**
   * withdrawal only: the guardado this money came out of. It shrinks that guardado's
   * reservation, so resgatar money that was set aside for something releases it.
   */
  fromDepositId?: string;
}

export interface Caixinha {
  id: string;
  name: string;
  color: string;
  /** The card whose faturas it pays. */
  cardId?: string;
  /** Optional goal for the balance. */
  targetAmount?: number;
  createdAt: string; // 'YYYY-MM-DD'
  /** Set once encerrada (balance is always 0 by then). */
  closedAt?: string;
  movements: CaixinhaMovement[];
}

/**
 * Plano por categoria: how much the household wants to spend at most on a category (or on one
 * of its subcategories) in a month. A row counts from its month on, until a later row changes
 * it, so next month starts with this month's plan; an `onlyMonth` row counts in its month alone.
 * Kept in categoryStore; read with selectors/categoryPlan.ts.
 */
export interface CategoryLimit {
  id: string; // limitId(): one per category, month and kind, so two devices never double it
  categoryId: string;
  subcategoryId?: string;
  from: string; // 'YYYY-MM'
  onlyMonth?: boolean;
  amount: number | null; // centavos; null = no limit (it ends the one before it)
  note?: string;
}
