# Finança — Personal Finance Tracker SPA

## Quick start
```bash
PORT=5174 npm run dev   # → http://localhost:5174
npm run build           # production build check
```
Note: `vite.config.ts`'s own fallback default is port `5173`, not `5174` — always set
`PORT` explicitly (as above), since the hub (`hub/src/config.ts`) expects `5174`.

This app is one piece of a larger suite — see
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map, port list,
and cross-app `postMessage` protocol before touching anything that talks to `hub`,
`investment-tracker`, or `fitness-tracker`.

## Language (i18n)

The UI speaks English and Portuguese (root `CLAUDE.md` § Language). App specifics:
- Dictionaries live in `src/i18n/dict/`, registered in `DICT_PARTS` (`src/i18n/index.ts`). They were
  split in two halves: `a-*.ts` (budget, dashboard + flow, savings, caixinhas, insights, garage,
  layout/shared/selectors) and `b-*.ts` (the other pages, forms, backup, dates). Each key is
  prefixed by its area (`budgetA.`, `dash.`, `flow.`, `savings.`, `caixinha.`, `insights.`,
  `garage.`, `layout.`, `sel.`), so a new string goes into the dict of the area it belongs to.
- Add a string: put the English and Portuguese text side by side in the dict, then call
  `t('area.key', { vars })` **at render time**. Module-level labels (NAV, SAVING_TONE,
  PAYMENT_METHOD_LABEL, FaturaChargesList's GROUPS, …) hold the key (`TKey`) and are rendered with
  `t()`. Plurals: `key_one` / `key_other` with `{count}`.
- `LangRoot` (`src/LangRoot.tsx`, mounted by `main.tsx` after `initLang`) re-mounts the whole tree
  when the language changes. `LangSwitch` sits next to the theme toggle in the sidebar footer.
- Dates and month names follow `locale()` / `getLang()` (`shortMonthLabel` is `jan/27` in PT,
  `Jan/27` in EN). **Money and number formatting stay pt-BR in both languages** (`formatBRL`,
  `toLocaleString('pt-BR')`, the `R$…k` chart axes).
- Data is never translated: category/entry names, caixinha names, the vehicle catalogue's stored
  values, colour names saved on a vehicle. `utils/vehicleCatalog.ts` is written out in both
  languages (`VEHICLE_CATALOG` / `VEHICLE_CATALOG_EN`, picked by `catalogFor()`).
- Same-in-both text lives in `src/i18n/allowlist.ts`; a real non-text line gets `// i18n-ignore`.
- Tests that assert Portuguese text pin it with `setLang('pt')` (in `beforeAll`, or at module level
  when the fixture is built at import time).

## Stack
Vite + React 18 + TypeScript + Tailwind CSS v3 + Zustand + Recharts + date-fns + React Router v6.
No backend — localStorage via Zustand `persist`. Currency: BRL (R$), all amounts stored as **integer centavos**.

---

## Pages

| Route | Page | What it does |
|---|---|---|
| `/` | Dashboard | Month navigator, salary plan vs actual, Resto card (salary−spending−savings), **"Para onde vai o dinheiro"** — animated Sankey + waterfall + sunburst with its own Mês/Ano/Tudo and Real/Planejado filters (see § Money flow below), day-by-day expected-vs-real-vs-avulsos chart (see § Expected vs. actual chart below), "A pagar" list, savings progress |
| `/spending` | Gastos avulsos | Ad-hoc ("Registrar gasto") spending, one `(year, month)` navigator for the whole page — "Transações" (day-grouped log, default tab) and "Análise" (by month, by day, by category/subcategory, by name) (see § Ad-hoc spending analysis below) |
| `/extrato` | Extrato | Every money movement in one list (`selectors/ledgerSelectors.ts` → `buildLedger`): gastos avulsos, planned lançamentos (paid, and what is still to pay on its due day), caixinha movements and Poupança movements. A parcelado purchase is listed once (its parcelas are left out). Mês/Ano/Tudo + navigator, search across every month, type chips, Pagos/A pagar, Pago com (conta or a card), category. Totals count money leaving the **account**: a card charge counts through its fatura. Clicking a row opens its editor (a pending one the PayModal), a caixinha row the caixinha detail, a Poupança row `/savings` |
| `/shopping` | Lista de compras | What the household still needs to buy: quick-add with estimate/category/priority, "Onde está a necessidade" stats per category, a "Montar compra" budget planner, and a bought-flow that links each item to the lançamento that paid for it (see § Lista de compras below) |
| `/budget` | Orçamento | "Para onde vai o dinheiro" panel + one expandable list of the year's months (see § Orçamento page below) |
| `/plan` | Plano por categoria | The most the household wants to spend per category / subcategory, this month and the next ones, and how the month is keeping to it (see § Plano por categoria below) |
| `/payments` | Pagamentos | Everything that comes back every month, four subtabs — **Cartões** (faturas, how much of each is itemised, that card's parcelamentos), **Parcelamentos** (grouped by what to do about them), **Recorrentes** (contas fixas vs. assinaturas), **Caixinhas** (temporary pots that set money aside for next month's fatura — see § Caixinhas de fatura). See § Pagamentos below |
| `/debts` | Dívidas | Per-debt total/paid/remaining, payoff ETA, and the lançamentos paying it down (see § Dívidas below) |
| `/savings` | Poupança | Two levels: **savings wallets** (the grid's columns — where money is planned/logged month by month, each optionally connected to Investment-app wallets) and **goals** (a target amount funded by one or more wallets, with progress + ETA). See § Savings wallets vs. goals |
| `/projects`, `/projects/:id`, `/projects/:id/stage/:stageId` | Grandes planos | Big plans (build a house): roadmap of stages, costs, notes, lists, links, files (see § Big plans) |
| `/garage` | Garagem | Per-vehicle cost tracker (HR-V, the sold moto): animated hero, revisions by km/time, fuel km/L, R$/km and R$/mês, planned purchases, optional link to the budget (see § Garagem below) |
| `/taxes` | Impostos | Receita Federal (Simples Nacional) predicted-vs-paid tracking per year (see § Taxes below) |
| `/categories` | Categorias | CRUD categories + inline-editable subcategories |
| `/insights` | Insights | Three tabs — **Mensal** (default): one month's real money flow, planned-vs-actual per category, trend vs previous month (see § Monthly insights below); **Categorias**: the categories that actually move month to month, each with a trailing trend and month-over-month delta; clicking one opens `/insights/category/:id`, the full analysis with every lançamento editable in place (see § Category insights below); **Anual**: the year at a glance — KPI row, month-by-month spent vs plan, sobra per month, ranked categories with drill-down, category trend, cumulative savings (see § Annual insights below) + JSON backup export/import (see § Backup below) + CSV report download (see § Reports below) |

---

## Key data model (`src/types/index.ts`)

```typescript
MonthlyEntry      year/month/categoryId/subcategoryId/plannedAmount/actualAmount
                  isPaid/paidDate/dueDayOfMonth/templateId?/installmentPlanId?
                  // actualAmount doubles as a running "paid so far" total for
                  // partial payments — see recordPayment() below; isPaid only
                  // flips true once it reaches plannedAmount (or is forced).
                  + creditCardId?/linkedCreditCardId? — see § Credit Cards below
                  + isTaxPrediction? — set only by generateTaxEntries(), see § Taxes below

SpendingTemplate  plannedAmount (default) + monthlyAmounts?: Record<number,number>  // per-month overrides
                  + creditCardId?/linkedCreditCardId? — same two credit-card fields as
                  MonthlyEntry, propagated onto every entry it generates

CreditCard        id/name/color + lastFour?/dueDay?/closingDay? + creditLimit? (centavos;
                  closingDay/dueDay drive faturaMonthFor, see § Caixinhas de fatura)

InstallmentPlan   totalAmount/monthlyAmount/numberOfMonths/startYear/startMonth
                  → auto-generates MonthlyEntries via syncInstallmentEntries()

MonthConfig       plannedSalary/actualSalary/receipts?: SalaryReceipt[]  (per year+month)
                  + plannedSalaryUSD?/plannedRate? — set when this month's expected salary
                  was given in dollars: plannedSalary = its dollars × Investment's USD rate
                  (components/shared/UsdSalarySync.tsx + utils/usdSalary.ts). Per month:
                  setting one never changes another (finance-entries v3; before, a single
                  `salaryUSD` overwrote every current and later month)
                  // actualSalary is a DERIVED sum of `receipts` once any exist — kept
                  // in sync by addSalaryReceipt/deleteSalaryReceipt so every older
                  // consumer of actualSalary (selectors, DashboardSummary,
                  // MonthList, ParentBridge) keeps working unchanged. A
                  // pre-existing actualSalary from before receipts existed gets
                  // folded into a synthetic first receipt the first time one is added.

SalaryReceipt     id/date/amountBRL (centavos) + amountUSD?/rate?/syncedToInvestment?
                  // one deposit toward a month's salary; amountUSD+rate only set
                  // when synced to Investment (see root CLAUDE.md § salary-receipt)

SavingGoal        id/name/color + linkedWalletIds?: string[] + currency?
                  // currency: what the wallet HOLDS (undefined = BRL). A foreign
                  // wallet is revalued at today's rate — see § Savings wallets in
                  // another currency.
                  // NOT a goal despite the name — this is a savings WALLET, one
                  // column of the Poupança grid. linkedWalletIds connects it to
                  // Investment-app wallets (e.g. a Nubank caixinha) so what
                  // landed there is read back instead of re-typed. The type name
                  // and the store's goals/goalId fields are historical; see
                  // § Savings wallets vs. goals.

SavingsTarget     id/name/color/targetAmount + walletIds: string[]
                  // An actual goal: how much you want to juntar, funded by one or
                  // more SavingGoal (wallet) rows. Only these show in "Progresso
                  // das metas". Pre-v3 the target lived on the wallet itself.
MonthlySaving

Debt              id/name/color/totalAmount (centavos) + openingPaid?
                  + categoryId?/subcategoryId? + installmentPlanIds?: string[]
                  // Pure overlay on the budget: the two optional source fields
                  // say which existing lançamentos pay it down, nothing is
                  // logged twice, and deleting a Debt deletes no entry.
                  // See § Dívidas.

ShoppingItem      id/name/categoryId/subcategoryId?/estimate (centavos)
                  /priority ('urgent'|'need'|'want')/note?/link?/createdAt
                  /status ('open'|'bought'|'dropped') + boughtDate?/actualAmount?
                  /linkedEntryId?
                  // Never counted anywhere: the linked MonthlyEntry is the real
                  // money. actualAmount is frozen at purchase so it survives the
                  // lançamento being deleted. See § Lista de compras.

CategoryLimit     id/categoryId/subcategoryId?/from ('YYYY-MM')/onlyMonth?
                  /amount (centavos, null = the plan ends here)/note?
                  // A ceiling, never money. See § Plano por categoria.
```

---

## Accounts: shared data and "Adicionado por"

Finança's data is **shared** by Vadym and Joyce through `sync-server` (root `CLAUDE.md`
§ Accounts and sync; `src/sync/appSync.ts`, keys = every store below).
- **Time of day**: `MonthlyEntry.paidTime` (and `time` on caixinha and Poupança movements), `'HH:MM'`, set by the
  stores when something is logged on the day it happens (`utils/entryTime.ts` → `timeFor`); unset for a past day
  and for everything logged before times existed. "Registrar gasto" and the entry form can change it. Lists by
  day use `newestFirst`: timed rows newest first, then untimed ones, last logged first. mcp-server mirrors it
  in `financeTimes.js`.
- `MonthlyEntry.addedBy` is the person id of who added it. `financialStore.addEntry` sets it
  from `currentPersonId()` (`src/sync/people.ts`), so every creation path (MonthDetail,
  `useEntryEditor`, Registrar gasto / `cardPurchase.ts`, `vehicleBudgetLink.ts`) gets it.
  Generated entries (templates, parcelas, tax forecasts: `isGeneratedEntry`) have none.
- Existing data is the owner's: `finance-entries` **v2** migrate, the one-time dev adopt
  (`prepareFinanceAdopt`, now off: `allowAdopt: false`) and `applyImport` of an old backup all run
  `markEntriesAddedBy(entries, 'vadym')` (`src/utils/addedBy.ts`).
- Generators use **deterministic ids** (`stableEntryId`: `tpl-<templateId>-<y>-<m>`,
  `inst-<planId>-<y>-<m>`, `tax-<type>-<y>-<m>`), so two people opening the same month at
  once create the same entry and the sync merge keeps one.
- UI: `AddedByBadge` (initials, "Adicionado por …") on EntryRow, EntryTableRow and the
  Gastos avulsos log; `AddedByFilter` ("Adicionado por: Todos · Vadym · Joyce") above that log.
  The sidebar shows `SyncStatusBadge` (who is signed in, saved / saving / offline / paused).
- With sync on, `main.tsx` skips the seed and the one-off migrations (the server's copy is
  already migrated); `dedupeStoredIds` still runs. The disk backups below keep running too.
- Tests: `src/store/addedBy.store.test.ts`, `src/components/shared/addedBy.render.test.tsx`,
  `src/sync/*.test.ts`.

## Big plans (`/projects`)

Plans over months or years: `Project` → `stages` → `costs` → `payments`, plus notes, lists, links and files on
both the plan and each stage (`src/types/projects.ts`; amounts in centavos, months `YYYY-MM`).
- **Separate from the budget, by the owner's choice**: nothing here creates a lançamento or counts in Resto,
  Orçamento, Insights or the hub. Don't add it to those sums.
- Every sum is in `selectors/projectSelectors.ts` (ported in `mcp-server/financeProjects.js`: keep in step). A cost
  without a month is spread over its stage's months; what is unpaid from past months falls on this month;
  the reserve is a percentage of what is still to pay.
- Roadmap: `components/projects/Roadmap.tsx`: `RoadmapTimeline` from 768px, `RoadmapPath` on phones.
- House drawing (`HouseCard.tsx`, `HouseDrawing.tsx`, sums in `selectors/houseSelectors.ts`): `Project.house` holds one row
  per part of the house (`HOUSE_PARTS`, id = the part) with the stage that builds it; a stage can build several. A part is
  ready when its stage ends; one stage's parts begin one after another over its months; a stage not marked done is
  never ready today. `suggestHouse()` proposes the links from stage and cost names (PT/EN) and fills them for a new
  plan made from the house stages; an existing plan gets an offer when its stages look like a house. A row whose
  stage is gone is ignored. A new part needs: `HOUSE_PARTS` (also in `mcp-server/financeProjects.js`), its words, its
  drawing and its name in `c-projects.ts`.
- Files: `utils/projectFiles.ts` uploads to sync-server (`/__sync/files/finance`); the store keeps only a row. Photos
  over 2400px, and HEIC where the browser can read it, become JPEG first. **The JSON backup has the rows, not
  the pictures.** Deleting a file, stage or plan moves its files to the server's 30-day trash.
- Every list row has an `id`, so two people editing the same plan merge row by row.

## Zustand stores (`src/store/`)

| localStorage key | File | Owns |
|---|---|---|
| `finance-categories` | `categoryStore.ts` | Category, Subcategory, CategoryLimit (`categoryLimits`) |
| `finance-templates` | `templateStore.ts` | SpendingTemplate |
| `finance-entries` | `financialStore.ts` | MonthlyEntry, MonthConfig |
| `finance-savings` | `savingsStore.ts` | SavingGoal, MonthlySaving |
| `finance-installments` | `installmentStore.ts` | InstallmentPlan |
| `finance-credit-cards` | `creditCardStore.ts` | CreditCard |
| `finance-debts` | `debtStore.ts` | Debt (see § Dívidas) |
| `finance-investment-savings` | `investmentSavingsStore.ts` | Replica of Investment-app savings (see § Investment sync) |
| `finance-suggestions` | `suggestionStore.ts` | Dismissed recurring-suggestion signatures |
| `finance-shopping` | `shoppingStore.ts` | ShoppingItem (see § Lista de compras) |
| `finance-vehicles` | `vehicleStore.ts` | Vehicle, VehicleExpense (see § Garagem) |
| `finance-foreign-wallets` | `foreignWalletStore.ts` | ForeignWallet + its top-ups (see § Cards in another currency) |
| `finance-caixinhas` | `caixinhaStore.ts` | Caixinha + its CaixinhaMovement log (see § Caixinhas de fatura) |
| `finance-projects` | `projectStore.ts` | Project (big plans, see § Big plans) |

`finance-entries` also holds `skippedTaxMonths` (year → months) — see § Taxes.

**Every store is versioned.** `finance-categories` (v3), `finance-templates` (v2) and
`finance-savings` (v4 — v2 `linkedWalletId` → `linkedWalletIds`, v3 splits wallets from
goals, v4 resolves hand-ticked ✓ rows via `dropManualConfirmations`, v5 adds `statsStart`) have real migrations;
every other store declares `version: 1` with an identity
`migrate` (no schema change — it only exists so the next shape change has a hook
instead of zustand discarding a version-mismatched payload). Bump the version and
extend that store's `migrate` when changing a persisted shape. Test:
`src/store/persistVersions.store.test.ts`.

**Delete cascades (detach, never delete history):**
- `creditCardStore.deleteCard(id)` also clears `creditCardId`/`linkedCreditCardId`
  pointing at it on entries (`financialStore.clearCreditCardRefs`), templates
  (`templateStore.clearCreditCardRefs`) and installment plans' `creditCardId`
  (`installmentStore.clearCreditCardRefs` — otherwise the next
  `syncInstallmentEntries` would re-stamp it). Entries themselves are kept.
- `templateStore.deleteTemplate(id)` also clears `templateId` on entries generated from
  it (`financialStore.clearTemplateRefs`) — they stay as standalone entries.
- `installmentStore.deletePlan(id)` is the exception: it **does** delete every entry of
  the plan, paid ones included (`removeInstallmentEntries`) — the confirm dialog says so.
- `savingsStore.deleteGoal(id)` deletes every `MonthlySaving` of that goal.
Test: `src/store/deleteCascades.store.test.ts`.

**Generation runs in effects, never during render.** `Dashboard.tsx` and
`MonthDetail.tsx` call `generateFromTemplates`/`generateTaxEntries` from a
`useEffect` keyed on `(year, month)`; `Taxes.tsx` from one keyed on `year`. Writing
to a store mid-render updated other subscribed components while React was still
rendering (regression test: `src/pages/Dashboard.render.test.tsx`).

`financialStore` has two bulk actions:
- `generateFromTemplates(year, month, templates)` — creates entries from recurring templates (uses `monthlyAmounts[month] ?? plannedAmount`)
- `syncInstallmentEntries(plan)` — creates/updates/removes MonthlyEntries for an installment plan range

`financialStore` also owns two narrower generators:
- `syncCreditCardBill(creditCardId, year, month)` — recomputes one card's bill entry
  amount for one month from that month's tracked charges. **Currently has no caller
  anywhere in the app** (see § Credit Cards below) — don't assume bill amounts are
  actually kept in sync just because this function exists.
- `generateTaxEntries(year, month)` — predicts and inserts a Receita Federal entry for
  a month if income data exists and one doesn't already exist there, unless that month
  is in `skippedTaxMonths`; idempotent (see § Taxes below)

Payment/receipt actions on `financialStore`:
- `togglePaid(id)` — direct on/off toggle, used when un-paying an already-fully-paid entry
- `recordPayment(id, amountNow, markComplete)` — adds `amountNow` on top of whatever's already paid; `isPaid` flips true once the running total reaches `plannedAmount`, or immediately if `markComplete` is true (settling for less than planned)
- `resetPayment(id)` — clears all payment progress (partial or full) back to unpaid
- `addSalaryReceipt(year, month, receipt)` / `deleteSalaryReceipt(year, month, id)` — itemized salary deposits; keep `MonthConfig.actualSalary` in sync as their sum

`savingsStore` mirrors that pattern for savings:
- `addSavingMovement(year, month, goalId, movement)` / `deleteSavingMovement(year, month, goalId, id)` —
  itemized deposits/withdrawals; keep `MonthlySaving.actualAmount` in sync as their
  net (see § Savings movements)

---

## Seed data
`src/seed.ts` → `seedIfEmpty()` called in `main.tsx`. Seeds 2026 data from the user's Excel on first load.
Jan–May marked paid, Jun = current month (unpaid), Jul–Dec = planned.
Reset: clear localStorage key `finance-seeded` in DevTools → refresh.

## One-off migrations (`src/migrations/`)

Small scripts that patch `localStorage` directly (not through Zustand actions) for a
specific historical data issue — adding categories that didn't exist in the original
seed, fixing a mis-parented subcategory, importing a batch of tax history, etc. Each
is called once from `main.tsx`, in file order, and self-guards with its own
`localStorage.getItem('<flag-key>')` check so it only ever does real work once per
browser profile. They read/write the raw persisted Zustand JSON shape directly
(`{ state: {...}, version }`) rather than importing the stores, specifically so they
can run before React (and any store's `persist` hydration) exists yet.

**Sequencing gotcha (fixed):** `main.tsx` used to `import App from './App.tsx'`
statically at the top of the file, above the migration calls. ES module imports are
hoisted and evaluated before any of a module's own top-level statements run — so
`App.tsx`'s whole import graph (which transitively imports `categoryStore.ts`,
`financialStore.ts`, etc.) actually finished loading, and every Zustand store had
already hydrated from `localStorage`, *before* any migration function call executed.
A migration's very first run would still write the correct fix to `localStorage`, but
the already-hydrated store — and everything React rendered from it — kept showing
the stale pre-migration data for that entire page load; the fix only became visible
on a *second* refresh. `main.tsx` now loads `App.tsx` with a dynamic `import('./App.tsx')`
after every migration call, so nothing that touches a store evaluates until
`localStorage` is already in its final, migrated state — one refresh is enough. Any
new migration must keep being added *before* that `import('./App.tsx')` line, and
none of the migration modules themselves should import a Zustand store (they don't
today — grep for `useXStore` in `src/migrations/` if you're ever unsure).

**Id-generation gotcha:** several of these migrations used to roll their own id
generator — a per-file `let idCounter = 0` combined with `Date.now().toString(36)`.
Since `main.tsx` calls every migration synchronously back-to-back, two migrations
each minting their *first* id in the same JS tick produced the exact same string
(`Date.now()` is millisecond-resolution and JS easily runs several migrations within
one millisecond) — which is exactly what caused `addRecommendedCategories.ts` and
`addElectronicsCategory.ts` to occasionally hand two unrelated categories the same
id, corrupting everything keyed by `categoryId` (subcategories, entries, templates)
for both. Fixed by switching every migration's id generation to the shared
`nanoid()` from `src/store/nanoid.ts` (timestamp + random + a module-shared counter
— collision-safe across every caller, not just within one file). `dedupeCategoryIds.ts`
is a one-off repair for stores that already got hit by this: it splits any category
id shared by more than one category into a fresh unique one. If you ever add a new
migration that mints its own ids, use `nanoid()` — never re-invent one.

**Duplicate ids make a picker leak options — `dedupeStoredIds` runs on every boot.** The
Subcategoria picker showed "Aluguel/Financ." under *every* category. The store held two
Casa rows with the **same id**, `sub-aluguel` ("Aluguel/Financ." from the user's seed and
"Aluguel" from the store's own seed list, added by an older persist migration that matched
on name but not on id). Every list is keyed by `id`, and React cannot reconcile two
children with one key: opening the form on Casa (the first category, so the default) and
then switching leaves the stale `<option>` in the DOM, first in the list, under whatever
category is picked next. The data looks innocent — one row per category, nothing stray —
which is why four earlier attempts (a "stray copies" repair, a bumped migration version,
an anchor-by-name fix, a most-used-category fix) all found nothing to repair. Reproduced
in `QuickExpenseForm.render.test.tsx`, which also pins React's "two children with the same
key" behaviour so nobody "fixes" this by filtering harder.

`withUniqueIds()` keeps the first row for an id and gives later ones a fresh `nanoid()`.
Nothing is deleted or remapped: lançamentos pointing at the shared id stay with the first
row, which is the one the user actually had. It covers categories and subcategories, runs
from `main.tsx` (before any store hydrates) **and** from `applyImport` — a backup taken
while the store held a duplicate would bring it straight back — and has no guard flag, so
it also catches duplicates that arrive later. If a picker ever shows an option under the
wrong category, **check for repeated ids in the store first**, not for misparented rows.

`fixAluguelSubcategoryParent` (`repairAluguelSubcategory`) predates this diagnosis and
targets a different, hypothetical problem — copies of "Aluguel/Financ." parented to other
categories. It never fired on the user's data and is kept only as an idempotent safety net
(also run on import). Its semantics, if you touch it: it anchors on `cat-casa`, then the
name "Casa", then the `sub-aluguel` row's category, then the most-referenced category; a
lançamento in a losing category keeps its category and amounts and only loses the
subcategory label, because remapping would leave a "Transporte › Aluguel/Financ." pair no
picker can show or edit. Tests: `migrations.test.ts`, `backup.store.test.ts`.

**Duplicate-subcategory self-heal, live in the app:** boot migrations like
`fixAluguelSubcategoryParent.ts` are guarded to run only once, so they can't recover
from a fresh duplicate created *after* they last ran (e.g. every time the id-collision
bug above fired). `DuplicateSubcategoriesBanner.tsx` (rendered at the top of
`Categories.tsx`) is the durable fix: it recomputes `duplicateSubcategoryGroups()`
(`src/selectors/categoryUsageSelectors.ts`) from current data on every render — any
subcategory name shared by 2+ categories is a bug (a subcategory belongs to exactly
one category) — and merging is one click, reusing the same `reassignCategory` actions
(`financialStore`/`templateStore`/`installmentStore`) `TransferModal` already relies
on, then `deleteSubcategory` on the now-unused duplicate. No reload needed, and it
self-heals regardless of how a future duplicate gets created.

---

## UX conventions
- **`Layout.tsx`'s `<main>` carries `min-w-0`, and removing it breaks every wide
  page.** It's a flex item, so it defaults to `min-width: auto` and grows to fit its
  widest child rather than shrinking. Poupança's month × wallet grid then stretched
  the whole page sideways — the header buttons and goal cards scrolled off screen with
  it — and the table's own `overflow-x-auto` never engaged, because its parent had
  already made room for it. With `min-w-0` the page never scrolls horizontally; only
  the table does, inside its wrapper. Any new wide content belongs in its own
  `overflow-x-auto` container for the same reason.
- **A wide table pins its own headers** (Poupança's month × wallet grid is the
  reference implementation, `src/pages/Savings.tsx`): the `Mês` column sticks left,
  the header row sticks top, and the `Total` row sticks bottom, so neither axis of
  scrolling leaves you guessing which row or column you're reading. Three things are
  load-bearing and easy to get wrong:
  1. **The wrapper must scroll in both directions.** A sticky header anchors to its
     nearest scrolling ancestor, so `overflow-x-auto` alone gives `top-0` nothing to
     stick against — it scrolls away with the page. The wrapper is
     `overflow-auto max-h-[70vh]`, which moves the vertical scroll inside the box.
  2. **`border-separate border-spacing-0`.** Tailwind's preflight collapses table
     borders, and a collapsed border belongs to the table grid rather than the cell,
     so a sticky row leaves its own border behind. Every border therefore sits on a
     cell — see the `HEAD_CELL`/`BODY_CELL`/`FOOT_CELL` constants at the top of the
     file, which exist so the per-cell classes can't drift apart.
  3. **Sticky cells must be opaque**, or the rows scrolling underneath show through.
     That also means the sticky cell can't inherit the row's `hover:` tint, so it
     repeats it via `group/row` + `group-hover/row:`.

- **Page-level "add" actions stay reachable while scrolled**, two ways. `Dashboard.tsx`
  and `Spending.tsx` pin the whole header (see the next bullet). Every other page with
  a long body — `Savings`, `Categories`, `CreditCards`, `Installments`, `Templates` —
  uses `components/shared/FloatingActions.tsx`: a bottom-right row of round icon
  buttons (primary in the corner; the label slides out on hover/focus, and is the
  `aria-label`), `fixed`, appearing only once the page is scrolled past `showAfter`
  (240px) so it never duplicates the header button that's still on screen. It also
  renders an `h-20` spacer in the page flow — every page mounts it last, so the
  last content (e.g. Poupança's Total row) can always scroll clear of the buttons;
  the old labelled, stacked pills sat permanently on top of it. Since they're
  icon-only, two actions on one page need distinguishable icons (Poupança: Wallet
  vs Target), not two `Plus`. It sits at `z-40`, below
  `Modal`'s `z-50`, so it can't float over an open dialog, and it's
  `pointer-events-none` while hidden. Pages whose header also carries a year picker or
  filters get this rather than a sticky header, which would eat a lot of vertical
  space. Visibility is read through `useSyncExternalStore`, **not** `useState` — a
  cached flag goes stale on client-side navigation, which fires no scroll event, and
  that showed up as the button stuck visible on a short page after routing there from
  a scrolled one.
- `Dashboard.tsx` and `Spending.tsx` both make their page header (title +
  month/year nav + "Registrar gasto") sticky from `md:` up, at `md:top-[var(--bar,0px)]`
  (under the menu bar when the sidebar isn't docked), with a bleed matching `Layout.tsx`'s
  responsive main padding (`-mx-3 -mt-3 px-3 pt-3 sm:-mx-6 … lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-8`).
  On a phone it isn't sticky: the bottom tab bar and a wrapped header would leave little
  room for the page. Added so "Registrar gasto" stays reachable while
  scrolled down through a long list instead of forcing a scroll back to the
  top. Its height isn't fixed (wraps on narrow viewports), so nothing below it
  should assume a fixed offset — `Spending.tsx`'s "Histórico" day-group
  headers used to be `sticky top-0` too and got de-stickied for exactly this
  reason (see the comment at that div). If you add a new sticky element
  beneath one of these page headers, give it enough top clearance (measured,
  not guessed) or leave it non-sticky.
- Click **○ circle** on any entry → PayModal. The single action button's label/color
  always reflects what the typed amount will do — green "Confirmar pago" for a full
  payment, amber "Registrar pagamento parcial" the moment you type less than
  `plannedAmount` — never a separately appearing/disappearing button.
- Partially-paid entries show an amber **◉ CircleDot** (vs. green ✓ when fully paid,
  plain ○ when untouched) and an amber-tinted row background.
- Click ○/◉ again when already paid → un-pays it (`togglePaid`); use PayModal's
  "Remover pagamento registrado" to reset a partial payment instead.
- **🔁** icon next to entry name = generated from a recurring template
- **📊** icon = installment plan entry
- Category group headers in budget table are **collapsible** (click header or chip)
- **Card activity is grouped per card** in the budget table (`splitBoardByCard()`,
  `selectors/cardBoardSelectors.ts`): after the categories, one collapsed row per card
  (💳 Nubank — fatura amount, R$ no cartão, nº de parcelas). Expanding shows the fatura
  entry first, then that month's charges on the card grouped by category (parcelas,
  card templates), plus a pointer to à-vista card avulsos. Category groups and chips
  contain only account payments. A parcelado purchase is never listed — its parcelas are.
- Sort controls on Name / Vence / Planejado columns (click to toggle asc/desc)
- **Resto** card = salary − planned spending − planned poupança (violet = projected, green = real once salary received),
  then "Já gasto" and one bar of the month's money (`restoBar`): já gasto, já guardado, ainda a pagar/guardar
  (striped), sobra.
- **Saved money is always resolved** (`resolveMonthSavings` / `hooks/useResolvedSavings.ts`): every reader of
  `actualAmount` (monthResto, the Poupança card, the hub summary, the CSV report) gets rows whose real result comes
  from the Investment sync for a connected wallet, else the log. Reading the stored rows showed "Poupança real
  R$ 0,00" for a month saved entirely through connected wallets (2026-12).
- Salary: set `plannedSalary` upfront → the Dashboard's salary card shows a
  "+ registrar recebimento" link (not received yet), "parcial · faltam R$ X" (amber,
  received less than planned so far), or "✓ recebido" (green, full) — click any state
  to open `SalaryModal` and add/remove itemized receipts. Checking "Sincronizar com o
  app de Investimentos" on a receipt fetches a live BRL→USD rate and pushes it to
  investment-tracker — see root `CLAUDE.md` § salary-receipt for the full flow.
- Due-day badge turns **amber** for day ≤ 5 (early-month bills like Contador)
- **Every destructive action asks first** via `components/shared/ConfirmDialog.tsx`
  (portaled, `role="dialog"`/`aria-modal`, focuses "Cancelar", Escape cancels only the
  dialog — never the parent `Modal`). The message says what will be lost (paid
  installments, a goal's history, detached entries, a synced salary receipt's
  Investment deposit that is *not* removed there, …). Entry deletes everywhere use the
  shared `components/budget/ConfirmDeleteEntry.tsx`. Render the dialog conditionally
  from a `pendingDelete` state; `onConfirm` performs the delete and clears it. Not
  confirmed (deliberately — frequent and easily redone): un-paying via the ○/✓ toggle,
  PayModal's "Remover pagamento registrado", and the duplicate-subcategory merge.

---

## Payment dates

Completing a planned payment goes through `PayModal` (budget rows in `EntryRow`/
`EntryTableRow` **and** the Installments page), which has a "Data do pagamento" date
field defaulting to today and capped at today (`max`) — bills are often paid on one
day and logged later. The date flows into `recordPayment(id, amount, complete,
paidDate)` / `togglePaid(id, amount, paidDate)`; both fall back to `getTodayISO()`
when omitted. An already-paid entry's date can be corrected in `EntryForm` (the "Data
do pagamento" field shown only when `isPaid`). `Modal` renders through a portal to
`<body>`, since `EntryTableRow` opens `PayModal` from inside a `<tbody>`.

## Pagamentos (`/payments`)

`Payments.tsx` is a shell with four subtabs (the fourth, **Caixinhas** — `?tab=caixinhas` — is
in § Caixinhas de fatura). The first three replaced three separate nav items
(`/installments`, `/credit-cards`, `/templates`), which forced you to cross-reference
by hand: a parcelamento charged to a card only makes sense next to that card's fatura.
The active subtab lives in the query string (`?tab=installments|recurring`, Cartões is
the bare `/payments`), so the hub's route memory (`orbit:route`) and the browser's back
button restore the one you were on. The three old paths still resolve — `App.tsx`
redirects them, because the hub persists a last path per app and a saved
`/installments` would otherwise land on a blank screen.

- **Cartões** (`components/payments/CardsTab.tsx`) — per card, a **limite** bar when
  `creditLimit` is set (`limitUsage`: charges lançados on faturas not paid yet — the open fatura,
  the closed one before it while unpaid, and every parcela still to come, since a parcelado
  purchase holds the limit until paid; only what is lançado here, so the real usage can be
  higher). Set it in the card form ("Limite"). Then this month's fatura and the
  next one, side by side (`selectors/cardBillSelectors.ts` → `faturaSummary`, unit-tested):
  paid on/a pagar, charges itemised vs "sem lançamento", and what was paid adiantado
  ("R$X pago adiantado → fatura de jan/27") or discounted ("−R$X já pago adiantado"). A paid
  fatura above its plan with nothing marked adiantado offers "foi adiantado? Descontar da
  próxima fatura". The sums: `covers = billed − advancedOut + creditIn`, `unlogged =
  covers − tracked`. Parcelamentos (`planProgress`): a card parcela counts as paid when the
  card's fatura for its month is paid (nobody ticks card parcelas). A plan whose parcelas
  were deleted is read from its own schedule. Running plans are listed with progress bars,
  the most still owed first, and finished ones fold behind "N quitados". Before this rework,
  the tab showed the one number it exists for: how much of the bill is actually itemised in
  lançamentos (`tracked`, entries with that `creditCardId`) vs. `unlogged`
  (`max(0, billed − tracked)`, amber). Nothing is written — same read-only rollup as the
  old page, see § Credit Cards. Also lists the installment plans charged to that card
  (`plan.creditCardId`), which is the usual reason a fatura is bigger than the loose
  charges you remembered to log, plus a collapsible 12-month strip.
- **Parcelamentos** (`components/payments/InstallmentsTab.tsx`) — grouped by what you'd
  *do* about a plan rather than one flat list: `due` (started, this month's parcela
  unpaid) → `active` (this month already paid) → `upcoming` (hasn't started) →
  `settled` (collapsed behind "mostrar"). Summary cards show total parcelado / já pago /
  compromisso mensal, where the monthly figure counts only `due`+`active` plans. Each
  plan expands into per-month chips, and paying one goes through the shared `PayModal`.
  Deleting a plan also calls `debtStore.clearInstallmentPlanRefs` so no Dívida keeps
  pointing at it.
- **Recorrentes** (`components/payments/RecurringTab.tsx`) — the old Templates page,
  split into **Contas fixas** and **Assinaturas**. The partition is
  `/assinatura|subscri/i` on the *category* name (the user's data has a real
  "Assinaturas" category), because a dozen small renewals you could cancel read very
  differently from rent and condomínio, which are fixed and not up for debate. Each
  section shows its own R$/ano total. Templates in the **Dívidas** category
  (`isDebtCategory()`, `selectors/recurringDebtSelectors.ts` — id `cat-dividas` or the
  name) are *not* listed here; a link points to `/debts`, which shows them (see § Dívidas).
  The card itself is the shared `components/templates/TemplateCard.tsx`, the delete
  confirm `DeleteTemplateDialog.tsx`.

## Caixinhas de fatura (`/payments?tab=caixinhas`)

The user's card workflow: buy on the card (often parcelado), put the same amount into a
Nubank caixinha right away, and take each parcela back out of it when that fatura is paid.
For example, R$500 in 5× means guardar R$500 now and take R$100 from the caixinha at each of
the next five faturas. A **Caixinha** (`caixinhaStore.ts`, key `finance-caixinhas`, **v2**,
guarded, in backups as `caixinhas`) is **one pot per card** (`cardId`), with an optional
`targetAmount` and a log of `CaixinhaMovement`s:
- `deposit` (guardado);
- `withdrawal` (resgatado to the account);
- `payment` (paid lançamento `entryId`);
- `transfer`, a withdrawal + deposit pair.

It is not a savings wallet: it never appears in Poupança, goals or the hub's `savingsTotal`.
v1 had one caixinha per fatura month (`payYear`/`payMonth`). `normalizeCaixinhas` (persist
migrate + `importData`) turns that month into `faturaYm` on its plain deposits.

**Reservations.** A deposit can say what it is for:
- `purchaseEntryId`: a card purchase. Its parcelas are reserved in order, or the à-vista
  purchase's single fatura (`faturaMonthFor`). A deposit made after the purchase skips
  parcelas whose fatura closed before the deposit date.
- `installmentPlanId`: a plan directly.
- `faturaYm` ('YYYY-MM'): one fatura.
- `forEntryIds`: specific **planned lançamentos** paid from the account (Casa → Faxina,
  Ozzy → Banho + Ração), filled in order up to each one's planned amount.
- none: **livre**.

A caixinha with no `cardId` is a plain pot for planned lançamentos (e.g. one for the house
that pays the Faxina, one for the pet).

`caixinhaReservations` gives each one its slices, plus `unallocated` (more guardado than
parcelas) and `orphan` (the purchase is gone, so the money counts as livre).

**The plan** (`caixinhaPlan(caixinhas, entries, cards, today)`) is the single source for
"how much to take".
- It walks each caixinha's months with a pool: reserved slices are added, and that card's
  fatura payments from the caixinha are subtracted.
- An unpaid fatura takes min(owed, pool, balance left), giving `takes` per caixinha
  (with the slices that explain it) and `coverByEntry`.
- Money reserved for a fatura that was paid from the account carries on to the next fatura.
- Livre money is never auto-suggested.
- `forEntryIds` reservations are walked first: an unpaid lançamento takes min(reserved −
  already paid from here, owed, balance left). Paid from the account instead, the money is
  released (livre), not carried. Their takes have no `cardId`; every take has `entry` (the
  lançamento to pay), and `takeTitle()` reads "Fatura de jan/27" or "Faxina · dez/26".

**Resto** (`caixinhaFlowByMonth(..., plan)`): per month, `net = deposited − withdrawn −
paidFromCaixinha − pendingCover`, where `pendingCover` is the plan's `coverByEntry` in the
fatura's month. `monthResto(config, entries, savings, caixinhaNet)` subtracts that net.
- Guardar takes money out of the Resto of the month you guardou.
- The fatura it covers is not counted again.
- Payments land in the month of the lançamento they paid.

The tested invariant is that the money is counted exactly once over all months
(`caixinhaSelectors.test.ts`). **Every Resto reader passes the net** through
`hooks/useCaixinhaFlow.ts`:
- `useCaixinhaFlow()` returns `(y, m) => flow`, and `useCaixinhaPlan()` returns `{plan, flow}`;
- the readers are Dashboard, MonthDetail, MonthList, Insights, ReportModal and
  ParentBridge;
- a new `monthResto` caller must pass the net too.

**Which entry is a card's fatura: `paysCardId`** (on `MonthlyEntry` and `SpendingTemplate`,
propagated by `generateFromTemplates`/`syncTemplateEntries`, cleared on card delete). It is
the **account payment** of that card's fatura, so unlike the display-only
`linkedCreditCardId` it still counts in Resto and "A pagar". TemplateForm's "Esta é a fatura
de" sets it, converting a legacy `linkedCreditCardId` on save.
- `faturaCardOf(e, cards)` reads `paysCardId`. As a fallback it matches the card name in the
  entry name together with "fatura" or Dívidas › Cartão de crédito.
- `isPayableFromCaixinha` is true for money that really leaves the account: not a card
  charge, not a linked bill, not an avulso.

**What is in a fatura** (`faturaCharges(cardId, y, m, entries, cards)`):
- a parcela counts in its own month;
- any other card charge counts by its date (paidDate, else the due day, else the 1st),
  mapped through `faturaMonthFor(card, date)` from `closingDay`/`dueDay`. For Nubank (26/4),
  after the 26th the charge skips a month. For Mercado Pago (12/14), it is due in the
  closing month.
- a parcelado purchase itself is excluded, since its parcelas count.

`faturaKnownTotal` sums them. Pagamentos → Cartões uses the same list for its "Rastr."
figure. `firstInstallmentMonth(date, card)` (`store/cardPurchase.ts`) uses `faturaMonthFor`
too, so a Nubank purchase on the 27th has its 1st parcela two months later.

**UI** (`components/caixinhas/`, every modal through `useCaixinhaActions`):
- **Registrar gasto** (`QuickExpenseForm`): any new card purchase offers "Guardar na
  caixinha «X»", or "Criar «Caixinha Nubank» e guardar" (unticked) when the card has none.
  The amount defaults to the full purchase and is editable. A preview reads "Tirar R$100
  da caixinha em cada fatura, de jan/2027 a mai/2027". Saving adds a deposit with
  `purchaseEntryId`.
- **PayModal** on a fatura:
  - `FaturaChargesList` shows "Nesta fatura do Nubank": parcelas (n/m), recorrentes,
    compras, outros, and a footer with "Não detalhado: R$X" and "Usar R$known";
  - one amount row per open caixinha with money, pre-filled from the plan's cover;
  - the title "Tirar R$X da caixinha" and "Reservado para esta fatura: …" explain why;
  - each row becomes a `payment` movement.
  On any other payable entry the rows start at R$0. Neither appears for a card charge or a
  foreign-currency entry.
- **A caixinha never pays anything itself** (the user's call, Dec 2026). The fatura or
  lançamento is paid where it always is — "A pagar" / Orçamento → PayModal — and the caixinha
  only *helps*: a "🐷 R$X da caixinha" chip on the row (EntryRow; EntryTableRow gets the amount
  from MonthDetail's single `useCaixinhaPlan()`, never one plan per row) and PayModal's
  pre-filled "Da caixinha" amount. Caixinha screens have **Guardar, Resgatar and edit/delete
  of each movement** — no Pagar button anywhere (it was removed from the card, the strip and
  the detail, with the pay/pick-bill flows of `useCaixinhaActions`). Resgatar works any time,
  for money taken back without paying anything.
- **Editing a movement**: `caixinhaStore.updateMovement(id, movementId, patch)` (a reservation
  field passed as undefined is removed; amount/date also move the other half of a transfer).
  `CaixinhaMovementModal` with `movement` edits it: amount, date, note and "Para quê?". Changing
  only the amount keeps the reservation exactly (a deposit for Banho + Ração stays both);
  picking another purpose never overwrites the amount. Payments can only be deleted (the money
  returns to the caixinha; the lançamento stays paid).
- **Resgatar from a guardado** (Dec 2026, after Ozzy's Ração money was resgatado but stayed
  reserved, and deleting that guardado took R$302 out a second time): a withdrawal can carry
  `fromDepositId` ("De qual guardado sai?" in the resgate modal, default Livre when there is
  livre money, else the newest guardado). `reservationOf` shrinks that deposit by
  `withdrawnFrom(c, id)`, so the money is released. The detail shows what is left of the guardado
  ("R$200 resgatado de R$500"), and a resgate can't exceed its source (`limitOf`; Livre is offered
  only when there is some), else the rest would leave money still shown as reserved elsewhere. **Deleting a guardado** whose balance it
  would push below zero is refused (`canDeleteDeposit`, enforced in the store too); a reserved
  guardado offers **"Só desvincular"** (`unlinkDeposit`: livre, money stays).
- **CaixinhaCard**: balance with a reservado/livre bar, "Tirar da caixinha em cada fatura"
  chips per month (expand for the slices), Guardar/Resgatar/Detalhes/Encerrar, Reservas,
  Histórico (edit/delete on hover).
- **CaixinhaMovementModal**: "Para quê?" is `ReservationPicker`, a search box over a grouped
  list (`searchList`: every word must start a word of the option, accent-insensitive, "de/para/com…"
  ignored; if nothing has every word it shows the closest matches, flagged "mostrando o mais
  parecido" — "purificador de ar xiaomi" finds "Purificador Xiaomi"; ↑/↓ + Enter). Order: **card purchases
  first**, grouped by month, newest first (`reservableItems(undefined, …)`: every card,
  parcelados with parcelas to come plus à-vista avulsos whose fatura hasn't closed; it fills in
  what is not yet reserved), then the caixinha card's next 3 faturas, then planned lançamentos
  (`reservableEntries`: unpaid account payments, this month and the next two), then **purchases
  logged without a card** in the last `NO_CARD_DAYS` (45, `noCard` items: avulsos, and paid
  one-off planned lançamentos with no template/parcela/fatura/tax — the user often logs a Nubank
  purchase as débito, or plans one and ticks it paid), then Livre. Picking a `noCard` one asks "Em qual cartão foi?"
  (pre-set to the caixinha's card) and saving sets `creditCardId` on that avulso, so it moves to
  the card's fatura (and out of Resto, where the fatura counts it) before it is reserved. A
  plain caixinha (Compras no ML) can hold a card purchase too: the reservation takes the
  purchase's card.
- **CaixinhaDetailModal** (`actions.open(c)`: click a caixinha on the Dashboard strip, its
  name or "Detalhes" in the tab): saldo with reservado/livre, Guardar / Resgatar,
  "Vai sair daqui" (the plan's takes, info only), then **every guardado** with its date and purpose
  and its schedule piece by piece (`reservationSchedule`: each slice `paid` from this caixinha
  with the date, `account` = paid from the account so the money carries on, `next`, `pending`),
  then Saídas; every guardado/resgate has edit + delete, a payment delete only. It stays mounted in `useCaixinhaActions`, hidden while one of its actions is open.
- **CaixinhasTab**: Guardado / Reservado / "Tirar na fatura de X" stats, "Como funciona",
  Encerradas.
- **CaixinhasStrip** on the Dashboard, fullest caixinha first: "Fatura de jan/27: tirar R$X daqui" and Guardar (always:
  a caixinha holds several purchases); clicking the caixinha opens its detail.
- **EntryRow** ("A pagar"): a "🐷 R$X da caixinha" chip on a covered fatura.

**Paying a planned lançamento on a card** (Ração in 3× on Nubank). PayModal on an unpaid
account payment (not a fatura, card charge or foreign-currency entry, nothing paid yet) has
"Pago com: 🏦 Conta | 💳 Cartão" (`budget/CardPaymentFields.tsx`): card, parcelas (à vista–24×),
"3× de R$100 nas faturas do Nubank, de jan/27 a mar/27". Confirming calls
`payEntryOnCard` (`store/cardPurchase.ts`): the entry stays on the board, paid, with
`creditCardId` + `paidOnCard`, so it leaves this month's Resto like any card purchase; in
parcelas it gets an InstallmentPlan (`purchaseEntryId`) exactly like Registrar gasto. Caixinha
money reserved for it (`forEntryIds`) becomes a `purchaseEntryId` deposit, so the caixinha now
covers its parcelas; a deposit shared with other lançamentos (Banho + Ração) is split, the
lançamento's share becoming its own deposit with the same date
(`caixinhaStore.reservationsToCardPurchase`). Un-paying or "Remover pagamento"
(`financialStore.undoCardPayment`) deletes the parcelas, clears the card and reserves the money
for the lançamento again (`reservationsToEntry`). `syncTemplateEntries` keeps the card on a
`paidOnCard` entry. Tests: `store/payEntryOnCard.store.test.ts`, `caixinha.render.test.tsx`.

**Paying a fatura adiantado.** When a fatura's payment goes above its plan, PayModal asks
whether the fatura was just bigger (charges not logged — nothing else changes) or paid
adiantado. Adiantado: `advanceTargets(fatura, cardId, extra, entries, cards)` spreads the
extra over the card's later unpaid faturas in order, each down to zero, and reports what fits
nowhere (`left`). PayModal generates next month's template entries on open (only the
templates `getTemplatesForMonth` schedules there — passing them all once created copies of
recurring bills in a month they don't belong to) so a
template fatura is there to take it. `financialStore.recordAdvance(fromId, targets)` lowers each
target's `plannedAmount` and records it both ways: `advancedTo` on the paid fatura,
`advanceCredits` on the discounted ones. Un-paying, resetting or deleting the paid fatura
calls `undoAdvance`, which gives the discount back; deleting a discounted fatura only drops
it from `advancedTo`. `syncTemplateEntries` keeps the credit off a new template amount. Resto
counts the extra once: it is in this month's `actualAmount` and out of next month's plan.
The discounted fatura shows "Já descontado R$X pago adiantado" in PayModal and a "−R$X
adiantado" tag in "A pagar". Tests: `store/advancePayment.store.test.ts`, render tests.

Un-paying or deleting a lançamento (`togglePaid` off, `resetPayment`, `deleteEntry`) calls
`clearEntryPayments`, so its money goes back into the caixinha. Deleting a caixinha
(confirmed) removes the other half of its transfers.

Tests:
- `caixinhaSelectors.test.ts` (500 in 5×, carry-forward, late deposit, orphan, caps,
  counted once);
- `caixinhaStore.store.test.ts` (v1 → v2);
- `cardPurchase.store.test.ts`;
- `components/caixinhas/caixinha.render.test.tsx`. It covers the PayModal charges list and
  suggestion and the Registrar gasto reservation, plus a creation regression: the form once
  did `onSaved?.(addCaixinha(data))`, and an optional call skips its argument too, so
  nothing was created.

## Carteiras (`/wallet`) and "Não rastreado"

**Earnings** (`financialStore.walletEarnings`, type `WalletEarning`): money the wallet person made on
her own (clothes sold, her site), with a note of where it came from — the "Joyce earned" button.
It never touches the account, so it is not in Resto; it adds to her balance (`walletSummary`:
sent + earned − spent − returned) and shows per month on Carteiras. Part of the backup (`walletEarnings`).

**Everyone has a wallet** (`walletPeople`), Vadym too: "her/Joyce" below means the wallet's person. The shared account is
nobody's. Tabs pick the wallet (`finance:wallet-person`, default one's own). `startWalletCategories` (main.tsx, after attach)
creates every `cat-wallet-<person>` category, so a wallet can have a limit in Plano por categoria before the first transfer.

**Carteiras** (`pages/Wallet.tsx`, `selectors/walletSelectors.ts`, `store/walletActions.ts`): the shared account's side
(this month's real Resto, avulsos, sent to Joyce) next to Joyce's (money sent − what she spent
from it, this month's figures, top category). The page moves money both ways (send, send back); her spends are logged in Gastos
avulsos → Registrar gasto, "Como pagou? → 👛 Carteira Joyce" (`paidFromWallet`), independent of
"Quem gastou" (`addedBy`, `WhoSpentPicker`, in QuickExpenseForm and EntryForm). No new store; both are `MonthlyEntry`s.
- **Transfer** (`walletTransferTo: 'joyce'`): a paid avulso in the category `cat-wallet-joyce`
  ("👛 Carteira Joyce", created with that fixed id). It leaves the account, so it counts in
  Resto, Gastos avulsos and the Extrato like any avulso.
- **Money sent back** (`isWalletReturn`: `walletTransferTo` with a **negative** amount; "Send back to the account",
  `addWalletReturn`): returns to Resto in the month of its date, shows in the Extrato as money in, and leaves her
  balance. By purpose it counts 0 and uses up transfers like a spend. Edited in `wallet/WalletMoveForm` (every entry
  editor routes there); more than the logged balance only warns. MCP: `finance_return_from_wallet`.
- **Her spend** (`paidFromWallet: 'joyce'`, `isQuickExpense`): never from the account. Like a card charge
  it is left out of `countableEntries` (Resto, Mensal, Anual, hub), recurring suggestions, the Extrato and the CSV
  category totals. Gastos avulsos lists it (counted as à vista in the payment split). By purpose it counts in its own category.
- **By purpose** (`spendCounter(entries, today, cards).spend(e)`): a transfer counts only the
  part no spend explains. Spends use up the oldest transfers first, so the money counts exactly once; the
  rest shows under "Carteira Joyce" as "sem detalhe". `spendCounter` works the map out itself.
- Balance = sent + earned − logged spends − returned; negative means more was logged than sent (her own money).

**Não rastreado** (`monthSelectors.untrackedOf` / `untrackedByMonth`, `hooks/useUntrackedByMonth.ts`): once a
month is over and salary was received, its positive real Resto is money nobody logged.
`MonthConfig.keptLeftover` says how much of it really stayed in the account (Dashboard → `UntrackedCard`,
past months only). The rest is a "❓ Não rastreado" category node in the money flow (Real basis,
`MoneyFlowInput.untrackedByMonth`), capped at the flow's own Sobra. Tests: `walletSelectors.test.ts`.

## Cards in another currency (`/wallet`, 💳 tabs)

A card outside Brazil (e.g. a hryvnia credit card), next to the people's wallets. `ForeignWallet`
(`types/foreignWallet.ts`, store `foreignWalletStore.ts`) holds the currency, the balance it starts from (negative =
owed) and its date, the limit, the monthly interest rate, and top-ups. Its id starts with `fxw-` (`isForeignWalletId`).
- **Spends and interest** (`cardInterest`) are `MonthlyEntry`s with `paidFromWallet` = the card; **payments from the
  account** have `walletTransferTo` = the card. So the wallet rules above apply as they are: only a payment counts in Resto, and by
  purpose the money counts once (a payment no spend explains, i.e. old debt, shows in the card's own category).
- `nativePaidAmount` is the amount in the card's currency and `actualAmount` the reais, frozen on the day. The balance
  uses only the native amounts; today's rate is just for display. `foreignWalletActions.saveForeignMove` writes both, and
  every entry editor routes these rows to `ForeignMoveForm`. MCP does the same in `mcp-server/financeForeignCards.js`, a port of the figures and actions here (keep in step).
- **Recurring payments on the card**: `SpendingTemplate.paidFromWallet` (set from the card's page, `ConnectedPayments`, from
  a logged spend with `repeatMonthly`, or in `TemplateForm`). Its entries carry `paidFromWallet` while still unpaid, so they
  are out of Resto from the start, but **only a paid entry moves the card** (`foreignRows`, `walletRemainders`). PayModal
  charges them to the card by default, and can charge any other planned bill to it (`payWithForeignCard`, whole bill
  only). Un-paying returns the entry to what its template says (`unpaidSource`). Paid ones keep their planned month and
  `plannedAmount` when corrected; `syncTemplateEntries` never drops a paid hand-logged spend.
- **Top-ups** (money that did not leave the account) live in the card, not in the budget.
- Movements before `openingDate` are ignored: the opening balance has them.
- **Interest** is an estimate (`accruedInterest`): each day's debt × rate × 12 ÷ 365 since the last recorded interest. No
  grace period or fees. "Record interest" is prefilled with it, to be corrected to what the bank charged.
- Not a refund source (`canRefund`), not in `walletLeftInMonth`, and only deletable while it has no movements.
Tests: `foreignWalletSelectors.test.ts`, `components/wallet/foreignWallet.render.test.tsx`.

## Dívidas (`/debts`)

A debt is a **lens over the budget, not a second ledger**. A `Debt` (`debtStore.ts`,
key `finance-debts`) names a total and points at the lançamentos that pay it down —
a `categoryId`(+optional `subcategoryId`) and/or `installmentPlanIds`. Nothing is ever
logged twice, and deleting a debt removes only the overview; every payment stays in the
budget exactly as it was (the confirm dialog says so).

`src/selectors/debtSelectors.ts` (unit-tested, `debtSelectors.test.ts`):

- `debtPaymentEntries(debt, entries)` — paid entries from either source, **deduped by
  entry id**, since a linked plan's entries usually sit in the debt's category too and
  double-counting would show a debt half paid off that isn't. Via the *category*, a card
  charge (`creditCardId`) is excluded — buying on the card is new debt, and the money
  only really leaves when the fatura (`linkedCreditCardId`, which *is* counted) is paid.
  An explicitly linked **plan** overrides that exclusion: most parcelamentos are charged
  to a card, and a debt the user deliberately pointed at one would otherwise sit at 0%
  forever. The one way to double-count is to link a plan *and* aim the debt's category
  at that same card's fatura.
- `debt.openingPaid` — what was already quitado before tracking started here, counted
  into `paid` without inventing lançamentos for it.
- `debtProgress(debt, entries, today)` — `monthlyPayment` averages over
  `PAYMENT_WINDOW_MONTHS` (6) **calendar** months, not just the ones that had a payment;
  a skipped month is part of how fast this is really going down. Payoff prefers the real
  **schedule** (the last unpaid installment of a linked plan) whenever
  `scheduledRemaining >= remaining` — that's a date, not an estimate — and only falls
  back to the trailing **pace** otherwise. `payoffBasis` (`'schedule' | 'pace' | null`)
  is what lets the page word it as "última parcela em" vs "nesse ritmo, acaba em"
  instead of presenting a guess as a fact; `null` means nothing was paid lately and the
  page says there's no previsão.
- `debtsSummary(debts, entries, today)` — the page headline (ainda devo / já pago /
  total / por mês), with the top progress bar segmented per debt in its own colour.

**Debts in another currency** (`Debt.currency`, e.g. a loan owed in dollars): `totalAmount`/
`openingPaid` are in that currency, and progress counts each payment's
`MonthlyEntry.nativePaidAmount` — the dollars that actually settled it — never the reais.
A payment without one is converted at `debtRateToBRL()` (today's quote → the rate the user
actually paid on this debt → 0) and flagged amber as an estimate. The page headline
(`debtsSummary`) is in reais, converting foreign debts at today's rate.
The dollars get onto entries via a template: `SpendingTemplate.currency` +
`nativePlannedAmount` (set in `TemplateForm`, "Pago em outra moeda") are copied onto every
generated entry, and `PayModal` then asks for the foreign amount first and only *suggests*
the BRL side (same `suggestedBRL`/`isBRLCorrection` rules as foreign savings). A
foreign entry is complete when the dollars reach `nativePlannedAmount`, whatever the reais.
`plannedAmount`/`actualAmount` stay BRL — the budget, Resto and hub card are unaffected.

**Pagamentos recorrentes** (`components/debts/RecurringDebtsSection.tsx`) — the recurring
templates of the Dívidas category (Terreno, a family loan…), moved here from Pagamentos →
Recorrentes. Independent of `Debt` records: shown even when none exist (then above the
"Nova dívida" prompt). Its own year picker; `recurringDebtsSummary()` gives total do ano /
já pago / falta / this month, per template and summed. Planned amounts come from the
generated entry when it exists (edited for that month) and from the template otherwise;
"pago" counts partial payments (`actualAmount`). Tests: `recurringDebtSelectors.test.ts`.

## Lista de compras (`/shopping`)

A list of intentions, **never a second ledger**. An open item is not money: it isn't in
Resto, the Dashboard, the hub card or any report. Once bought, the item points at the
lançamento that actually paid for it (`linkedEntryId`), and that lançamento is what counts,
exactly as it would without the list. Several items may point at one lançamento (one trip to
the store). Deleting the lançamento (`financialStore.deleteEntry` → `shoppingStore.clearEntryRefs`)
only unlinks: the item stays bought with its frozen `actualAmount`, and Comprados offers
"Vincular" again.

Selectors: `selectors/shoppingSelectors.ts` (unit-tested, `shoppingSelectors.test.ts`).
- `shoppingSummary()`: the four cards. The estimate accuracy is the mean signed
  (real − estimado) ÷ estimado over the last 10 bought items.
- `needByCategory()`: per category, the open estimate split by priority, sorted by
  weighted need (urgent×3, need×2, want×1). Also how much was bought from it in the last
  `RECENT_DAYS` (90), from the list itself, not the budget. `neglected` = has urgent/need
  items, nothing bought from it in 90 days, while other categories did buy. This feeds the
  "esquecida" tag and the amber warning.
- `planBasket()` ("Montar compra"): round-based. Each round every category offers its best
  item that still fits (priority, then oldest), and the offers are taken urgent-first, then
  neglected-first, then by weighted need. One item per category per round is what spreads
  the budget. Unticking an item in the modal re-flows the plan. The picks are page state
  only (a highlight plus "na compra"), never persisted.
- `entryMatchCandidates()`: ranks lançamentos from 45 days before to 15 days after the
  purchase. Points for same category/subcategory, name (`normalizeName` tokens), amount
  (equal ≤1%, close ≤15%, up to 3× = "várias compras?") and date. Never offered: card
  faturas, parcelas (link the purchase avulso instead), template-generated entries, tax
  guias, and planned (non-avulso) entries whose name+category sits in ≥3 months, i.e. a
  hand-typed monthly bill. Avulsos stay eligible even when they repeat, because a Mercado
  trip can pay for list items. `STRONG_MATCH` (6) is the score at which `BuyItemModal`
  pre-selects the best candidate. With no candidates it pre-selects "Registrar novo gasto
  avulso", otherwise "Não vincular agora".

UI (`components/shopping/`): `QuickAddBar` (guesses the category from a past list item, then
a past lançamento, until picked by hand; keeps category/priority between adds),
`OpenItemRow` (○ opens `BuyItemModal`; the priority pill cycles on click), `BuyItemModal` →
`EntryPicker` (candidates, "Buscar outro lançamento…", new avulso, none). A new avulso opens
`QuickExpenseForm` with `initial` + `onSaved(entryId)`, which links the item to whatever was
saved. Then `LinkEntryModal` (re-link from Comprados), `BasketPlannerModal`, `NeedPanel`,
`BoughtList`. The active tab lives in `?tab=bought`.

## Plano por categoria (`/plan`)

"Supermercado up to R$ 5.000": a ceiling per category or subcategory. With R$ 2.000 already planned it
shows R$ 3.000 left. It never blocks a spending and is not counted in Resto or any total.

- **Data**: `CategoryLimit` rows in `categoryStore.categoryLimits`, inside `finance-categories` on
  purpose. A tab still running an older build keeps fields it doesn't know in a store, but would drop a
  whole new storage key on its next save. A row applies from its month **until a later row changes it**,
  or to one month (`onlyMonth`, which wins for that month). `amount: null` ends the plan; `0` is a real
  plan ("nothing"). Ids are derived from month + category, so two devices setting the same plan merge
  into one row. Deleting a category or subcategory deletes its rows.
- **Math** (`selectors/categoryPlan.ts`, unit-tested): used = spent + still to pay; left = limit − used.
  Spending follows `spendCounter` (a card purchase counts in its own category, parcelas month by month,
  the fatura 0). The shopping list is shown ("buying it leaves…") but **never counted**. Amber from 85%,
  red above 100%. "Usually" is the average of the last three finished months that have data.
- A category and its subcategories can both have a plan; the page totals never add the two together.
- Past months are read-only.
- UI (`components/plan/`): the page (`?ym=YYYY-MM`) is for seeing and setting limits, not for reading.
  `PlanOverview` = all limits together in one bar. `PlanTable` = one line per category (bar, %, used / limit,
  left), folded; opening it shows the subcategories the same way, and only there the usual month and the
  shopping list. A category without its own limit stands for its subcategories' limits (`categorySummary`).
  The limit is typed in the line (`LimitCell`; keeps "only this month" and the note); `LimitForm` has the
  rest (only this month, note, remove). The order is fixed while the month is open. Elsewhere: `PlanStrip`
  on the Dashboard and in each open month of the Orçamento, `LimitHint` in both spending forms.
- ChatGPT does the same through `mcp-server/financePlan.js`, a port of the selector: keep them in step.

## Garagem (`/garage`)

What each vehicle really costs, as **its own ledger, kept apart from the budget**, like
the user's old `Car_Moto.xlsx`. `vehicleStore.ts` (key `finance-vehicles`, guarded, in
`ALL_STORES`/`GUARDED`/backup sections `vehicles` + `vehicleExpenses`) holds `Vehicle`s
and `VehicleExpense`s. Fuel is just an expense of type `combustivel` with `liters` +
`fullTank`, so there is one timeline and one total. `status: 'planned'` is an intended
purchase (e.g. a new wheel): listed under Planejado, never counted until marked done.

**Budget link** (`store/vehicleBudgetLink.ts`, the only module touching both stores;
`vehicleStore` must never import `financialStore`, which imports it):
"Também lançar no orçamento" on a *done* expense creates a paid quick-expense avulso
(`"HR-V · Bateria"`), category defaulted from the type (`utils/vehicleExpenseTypes.ts`,
resolved by id then name: maintenance → Transporte › Manutenção do carro, fuel →
Combustível, seguro → Seguros › Seguro do carro). Editing the expense keeps the
lançamento in step. Unticking leaves the lançamento and only unlinks.
`financialStore.deleteEntry` → `vehicleStore.clearEntryRefs` only unlinks. Deleting the
expense asks whether to delete the lançamento too (default: keep). Imported history is
vehicle-only, so it never double-counts budget months.

**Selectors** (`selectors/vehicleSelectors.ts`, unit-tested):
- `odometerPoints` merges purchase, "Atualizar km" readings and done expenses' km, and
  never lets the odometer go down.
- `kmPerDay` uses the nearest reading ≥180 days back, so old light-use years don't dilute it.
- `nextRevision` counts from the last done `revisao`. Due is `revisionEveryKm` or
  `revisionEveryMonths`, whichever comes first, using the km projected at the recent pace.
  It also gives an `estimatedKm` for today. When the projected date has passed but no
  reading confirms it, the card says "Provável" rather than "Atrasada".
- `costSummary` covers done only. R$/mês runs from purchase to `soldDate` or today;
  R$/km uses km driven.
- `fuelEconomy` measures full tank to full tank, partial fills included (also those without km; one
  without litres makes the stretch unmeasurable). `byKind` compares fuels (`fuelKind`: comum, aditivada,
  premium, etanol; `utils/fuelKinds.ts`) by R$/L, km/L and R$/km. A stretch is credited to the fuel
  already in the tank (the full tank that **opened** it), and to none when mixed.
  Its km/L is shown on that same opening fill-up; the newest one has none until the next full tank. Ported to
  `mcp-server/fuel.js`: keep in step.
- **Tank** (`selectors/fuelTank.ts`, unit-tested; ported in `mcp-server/fuelTank.js`: keep in step). Size: `Vehicle.tankLiters` (vehicle form), else the
  catalogue's `tankLiters` (HR-V 50 L). `tankFills` gives the level before/after each fill-up with a `basis`:
  `measured` (full tank: before = size − litres), `assumed` (`fullTank` unset: taken as full; only here,
  `fuelEconomy` still doesn't count it as full), `estimated` (partial: previous level − km ÷ km/L, using the
  stretch's own measured km/L when it has one) or `unknown`. `tankNow` is today's estimate (last level − km since,
  with the recent pace). Anything not `measured` shows "≈".
  UI: `TankPanel` (top of the Combustível tab: `TankGraphic`, a bar per fill-up + "Agora", habits) and
  `TankPreview` in the expense form while the litres are typed.

**Budget feed (the main link since Dec 2026).** `Vehicle.budgetCategoryId` points at a
budget category (the user's "Carro"). `selectors/vehicleBudgetFeed.ts` →
`allVehicleExpenses()` reads its lançamentos **live** as `VehicleExpense`s with
`source: 'budget'` and id `budget:<entryId>`. Nothing is copied, so fuel, IPVA,
licenciamento, revision parcelas and battery are counted once, and new ones appear
automatically. The rules:
- Unpaid entries come in as `planned`.
- Some entries are skipped: `budgetExcludedSubcategoryIds` (Autoescola),
  `budgetExcludedEntryIds` ("Tirar da Garagem"), faturas, card-purchase parcelas, and
  entries a Garagem-own expense already links.
- The type is guessed from the entry name, then the subcategory. Litres are parsed from
  the name ("44L").
- The fuel kind is read from the name too ("Gasolina aditivada"); a bare "Gasolina" has none.
- A new fill-up of a vehicle with a `budgetCategoryId` ticks "Também lançar no orçamento" by default,
  into that category.
- Km, litres, fuel kind and a type override live in `budgetExtras[entryId]`. The expense form edits
  only those; amount and date are edited in the budget.
- `nextRevision` ignores `source: 'budget'` rows without km (revision parcelas). A budget
  row whose `budgetExtras` gives it `type: 'revisao'` + `odometer` counts as the service.
- Revisions go by **milestone**: the next is due at the next multiple of `revisionEveryKm`
  after the last one, rounded (69 400 → 80 000, not 79 400).

**Details, value and maintenance**:
- `utils/vehicleCatalog.ts` holds the specs, the km plan and the "pontos de atenção" per
  km band for `catalogId`. They are catalogue/common-knowledge values, labelled as approximate.
- `utils/fipe.ts` + `hooks/useFipe.ts` fetch the public parallelum FIPE mirror. Only the
  model path is sent. The answer is cached 24h in `finance-fipe-cache`, which also keeps
  one value per reference month.
- `ValueCard` shows FIPE vs price paid, the next IPVA (FIPE × rate) and IPVA paid per year.
  For a sold vehicle it shows the sale price and the real net cost.
- `MaintenanceGuide` shows the next revision's checklist and the issues typical around the
  current or estimated km.

**Tabs per vehicle** (`?tab=`, with `?v=`): the page is split by area, never one mixed
history. `selectors/vehicleSections.ts` (unit-tested) maps every expense type to exactly
one `SECTIONS` area — Manutenção (revisao/manutencao/pecas), Combustível, IPVA e
documentos (ipva/licenciamento/seguro/multa), Compras (pneus/bateria/acessorios), Dia a
dia (estacionamento/pedagio/lavagem/outro) — so areas always sum to the vehicle total.
- **Visão geral** (default): hero, KPIs, `AgendaCard` ("Próximos": next revision, every
  planned item, the next IPVA estimate and the yearly licenciamento unless already
  planned — `agenda()`), one `SectionCards` card per area (12-month + total, opens the tab),
  cost-by-year chart.
- **Each area tab**: `SectionStats` (total / ano / 12 meses / último, by year, by type),
  its own planned list (Compras: "Lista de compras") and its own timeline (`expensesByMonth`: by year and
  month, each month with its total, count and litres; the bar compares months). Manutenção adds
  the revision card + `MaintenanceGuide`; Combustível the `FuelPanel`; IPVA `TaxesPanel`
  (next IPVA estimate vs last paid + year-by-year table; IPVA goes by the year in its
  title, `ipvaYearOf`). "Novo gasto" and "+ Planejar" default to the tab's first type.
- **Ficha**: `VehicleDetailsCard` + `ValueCard` (FIPE/price/sale only; IPVA moved out).

**UI** (`components/garage/`):
- `VehicleHero` is a parallax scene: day in light mode, night with stars in dark.
  `HondaHrvIllustration` (pure SVG, Azul Cósmico gradient) drives in, then the wheels
  spin, the body bobs and a specular sweep crosses the paint. The `Odometer` rolls its digits.
- Keyframes live in `garage.css`. Everything stops under `prefers-reduced-motion`.
- A sold vehicle gets `.garage-still`, which pauses the scene but lets the overlays'
  `garage-rise` fade-in finish; otherwise they freeze invisible at opacity 0.
- The rest of the page: `KpiTiles` (count-up), `NextRevisionCard` (km/time rings),
  `PlannedList`, `CostByType`, `CostByYearChart`, `FuelPanel`, `ExpenseTimeline`, and the
  forms `VehicleExpenseForm` / `VehicleForm` / `OdometerModal`.
- The selected vehicle lives in `?v=`.
- Tests: `vehicleSelectors.test.ts`, `vehicleBudgetLink.store.test.ts`, plus the backup/persist/export suites.

## Credit Cards (`/payments` → "Cartões")

`components/payments/CardsTab.tsx` lists registered `CreditCard`s (`creditCardStore.ts`)
and, per card, this month's fatura plus a collapsible 12-month strip of that year's
activity. A card's monthly bill is just another
`MonthlyEntry` — the link between a card and its charges is carried entirely by two
optional fields shared by `MonthlyEntry`/`SpendingTemplate` (`src/types/index.ts`):

- `creditCardId` — this entry/template is a **charge** on that card
- `linkedCreditCardId` — this entry/template **is the bill** for that card

**Card payments live in one subcategory**, Dívidas › "Cartão de crédito"
(`sub-cartao-credito`); the old per-card "Crédito Nubank" (`sub-nubank`) was merged
into it and deleted. A card's fatura is a planned "Fatura <card>" entry per month, a
plain **unlinked** entry: a `linkedCreditCardId` bill is display-only (`countableEntries`
skips it), so it would never count in Resto or show in "A pagar". **A fatura follows its charges**
(`store/faturaFollowsCharges.ts`, run by `faturaFollowsChargesRunner.ts` from `main.tsx` after
every entries/cards change).
An unpaid fatura with nothing paid is raised to its known charges minus `advanceCredits`; one the
app set itself (`faturaAuto` still equal to `plannedAmount`) also comes down when a charge goes.
A typed amount is never lowered (Nubank is partly itemised). For a card whose faturas have no
template, a month from now on with charges and no fatura gets one (id `fatura-<card>-<y>-<m>`,
so two browsers create the same one), copied from the latest fatura.
Faturas carry **`paysCardId`** instead. That marks them as
the account payment of the card's fatura, which still counts in Resto, and lets PayModal
list the fatura's known charges and the caixinha to take from (see § Caixinhas de fatura).
"Esta é a fatura de" in TemplateForm now sets `paysCardId`.
**Nubank is deliberately loose**: Fatura Nubank is *not* a `linkedCreditCardId` bill.
The user only partly itemises Nubank spending (some card purchases are logged as
débito, many not at all), and a linked fatura counts 0 in the by-purpose views,
which would hide that spending. It stays a plain Dívidas › Cartão de crédito
expense. Subscriptions charged to Nubank are `creditCardId` charges.

Both are normally set on a `SpendingTemplate` via `TemplateForm.tsx`'s "Cobrado no
cartão" (sets `creditCardId`) vs. "Esta é a fatura de" (sets `linkedCreditCardId`)
selects — mutually exclusive in the form — and then propagate onto every `MonthlyEntry`
`generateFromTemplates`/`syncTemplateEntries` create from that template. A one-off
charge or bill can also carry `creditCardId`/`linkedCreditCardId` directly without a
template (e.g. via `QuickExpenseForm`/`EntryForm`).

`CreditCards.tsx` computes each month's numbers purely by reading, not writing:
`getMonthCharges()` sums entries with that `creditCardId` (excluding the bill entry
itself), `getMonthBill()` finds the one entry with matching `linkedCreditCardId`, and
the page renders both side by side (Fatura vs. Rastr.) plus a percentage bar. The store
also has `financialStore.syncCreditCardBill(cardId, year, month)`, which would
recompute a bill entry's `plannedAmount` to match the sum of that month's charges —
but **nothing in the app currently calls it**. (`TemplateForm.tsx`'s helper text next to
"Esta é a fatura de" used to claim the amount is calculated automatically; it now says
to enter the bill amount, with tracked charges shown as a cross-check.) In
practice a bill entry's amount is whatever was typed into it directly (or whatever its
template's `plannedAmount` is) — the "Rastr." figure next to it is an independent,
read-only cross-check, not something the bill amount is actually kept in sync with.
Deliberately not auto-synced: tracked charges are often only part of the real
statement, so overwriting the bill with their sum would understate it. Wire
`syncCreditCardBill` to an explicit per-month "use tracked total" action if wanted.

## Taxes (`/taxes`)

`Taxes.tsx` tracks the "Receita Federal" (Simples Nacional, same guia — see
`src/selectors/taxSelectors.ts` for why only one `TaxType` is tracked) tax owed on this
freelance income, predicted ahead of time and reconciled against what's actually paid.
Logic lives in `taxSelectors.ts` + `financialStore.generateTaxEntries()`:

- The DAS for a given month's income is paid the **following** month
  (`incomeMonthFor`/`paymentMonthFor`) — the page's rows are keyed by income month (to
  match the user's own spreadsheet convention) even though the underlying
  `MonthlyEntry` is dated one month later, in the "Impostos" category.
- `generateTaxEntries(year, month)` (called from a `useEffect` for every month 1-12 of
  the viewed year plus January of the next year) predicts an amount via
  `predictTaxAmount()` — income for the entry's income-month × `taxRateForMonth()`,
  which forecasts the effective rate from the paid history (`paidRateHistory()`) with
  `forecastRate()` in `src/selectors/taxForecast.ts` (falls back to a hardcoded 5%
  only before any real payment exists). Simples Nacional is progressive on
  trailing-12-month revenue, so the rate only climbs while income keeps coming in;
  the model encodes that: **the last paid rate is a hard floor** and the trend can't
  go negative, so a forecast never dips below what was just paid and never falls
  month over month. On top of the floor: Holt linear smoothing (level + per-month
  trend), with its two weights picked from a small grid by backtesting each one over
  the history, then a retrospective bias correction — the mean relative error of the
  last `BIAS_WINDOW` (3) backtested guias, capped at ±5%. (It replaced a 3-month
  average, which dragged in rates already outgrown and forecast 5,2% right after a
  5,3% guia — every recent forecast landed 3–4% low.) Regression test with the
  user's real 2026 figures in `taxSelectors.test.ts`; model tests in `taxForecast.test.ts`.
- **Prediction accuracy** (`taxPredictionAccuracy()` → `TaxAmount.accuracy`): every
  paid guia after the first is backtested — the current model run with only the
  guias paid before it — and the signed error ((previsto − pago) ÷ pago) shows as a
  small `◎ −4.1%` next to "paga em X" (green ≤1%, amber ≤3%, rose above). Its
  tooltip also shows the amount the app actually displayed before payment, which
  survives in `plannedAmount` (or `predictedAmount`) of a paid generated entry. The
  legend line shows the mean absolute error over the last 6 (`meanPredictionError`).
- **Predictions refresh; they aren't write-once.** The generator used to only ever
  *insert*, and since the Taxes page generates all 12 months the moment it opens, every
  month was "already generated" within seconds and kept whatever income and rate existed
  at that instant — three consecutive months showed the identical amount while their
  incomes differed a lot (regression tests: `src/store/taxPredictions.store.test.ts`).
  It now also *updates*, but only an untouched, unpaid prediction:
  `MonthlyEntry.predictedAmount` records what the engine last wrote, so
  `plannedAmount !== predictedAmount` means the user corrected it by hand and their
  number wins; a paid entry is a real bill and is never rewritten; `predictedAmount:
  undefined` is a pre-existing entry from before the field existed, refreshed once and
  then stamped. Writes happen only when an amount actually changes, so the effect can't
  loop — which is why `Taxes.tsx`'s effect can safely depend on `entries`/`monthConfigs`
  and re-forecast the instant a guia is paid or an income is corrected.
- `isTaxPrediction: true` marks provenance only — it never changes once set, even when
  the entry is edited or paid.
- Deleting a Receita Federal entry records its `(year, month)` in
  `financialStore.skippedTaxMonths` (same idea as `SpendingTemplate.skippedMonths`), and
  `generateTaxEntries` skips those months — otherwise a deleted prediction came right
  back. There's no UI to un-skip yet; edit `skippedTaxMonths` if needed.
- The page shows Renda / imposto (green background once paid, amber while still a
  prediction) / Contador (a related but separate fixed monthly expense, shown for
  context only, excluded from the tax total and % column) / effective rate. Clicking
  any amount opens the normal `EntryForm` to edit it in place — once a real paid amount
  is entered, future months' predictions shift because the rolling average changes.

## Ad-hoc spending analysis (`/spending`)

`Spending.tsx` is driven by a single `(year, month)` navigator in the page header
(`prevMonth`/`nextMonth`, wrapping across a year boundary the same way
`Dashboard.tsx`'s own prevMonth/nextMonth does) — no more separate year-only
selector. Two tabs, **"Transações"** first/default:

- **"Transações"** (formerly "Lançamentos") — the principal view: `RecurringSuggestions`
  plus a day-grouped log (`groupQuickExpensesByDay()`) of that one month's ad-hoc
  entries, so landing on this page shows "what did I spend this month" rather than
  a whole-year history you have to scroll through.
- **"Análise"** — one year-scoped chart at the top, "Gastos avulsos por mês"
  (`MonthlySpendingByCategoryChart`, showing the shape of ad-hoc — `isQuickExpense`,
  see `quickExpenseEntries()` in `src/selectors/quickExpenseSelectors.ts` — spending
  across all 12 months of the header's `year`) — the one deliberate exception to the
  page's otherwise-monthly scope. Everything below it is scoped to the header's
  selected month: **day-by-day** stacked-by-category chart (`DailySpendingChart.tsx`),
  a "Por categoria" breakdown with subcategory drill-down, and a "Por gasto" table
  grouped by normalized name (click a row for that name's month-by-month trend).

Both tabs, and every section in "Análise" (including the year-wide chart), respect
the page's category filter chip (`filterCategoryId`). The summary cards ("Total em
{mês}/{ano}", "Lançamentos") sit above both tabs and are month-scoped too, so they
move with the header nav regardless of which tab is active.

`DailySpendingChart` caps series at the top 6 categories + an "Outras" bucket (same
legibility rule as the monthly chart, `MAX_SERIES`), buckets each quick-expense entry
into a day via `paidDate` (falls back to day 1 if unset), and replaces Recharts'
default tooltip with a custom one that lists the actual entries behind that day's bar
(icon, name, amount) rather than just the per-category stack totals — this is what
answers "where did the money go that day", not just "how much".

**Parcelado card purchases** (`store/cardPurchase.ts` → `saveCardPurchase`, unit-tested in
`cardPurchase.store.test.ts`). In "Registrar gasto", picking a card shows a **Parcelas** select
(À vista, 2×–24×). With ≥2 it writes two linked records: the **purchase** (quick-expense entry on
the purchase date, full amount — what this page lists and analyses) and an `InstallmentPlan` on
that card starting the **month after** the purchase (`firstInstallmentMonth`), whose entries are
the fatura parcelas (Pagamentos → Parcelamentos/Cartões). Links: `MonthlyEntry.purchaseInstallmentPlanId`
↔ `InstallmentPlan.purchaseEntryId`. The purchase is excluded from the card's itemised total
(`CardsTab` `monthBill`) since its parcelas already cover it; neither touches Resto (card charges).
Editing the purchase reshapes the plan; switching back to à vista or off the card deletes it;
deleting the purchase (`financialStore.deleteEntry`) deletes the plan; deleting the plan
(`installmentStore.deletePlan`) turns the purchase back into a plain card charge.

**Payment-method stats** (`paymentMethodSplit` / `paymentMethodByMonth` / `installmentsDueInMonth`
in `quickExpenseSelectors.ts`): the summary row shows the month's total with a split bar, **À vista**
(conta/débito/pix), **No cartão** (à vista + parcelado, a parcelado purchase counted in full on the
day it was bought) and **Parcelas nas faturas do mês** (every card installment entry that month —
what earlier purchases cost now). Análise adds a year-wide stacked "À vista vs. cartão, por mês"
chart (`PaymentMethodChart.tsx`, colours in `paymentMethodColors.ts`).

**Figures open their transactions** — every number at the top of the page (the three of
`AvulsoBudgetStrip` and the four summary cards) is a button that opens `SpendingFigureModal` with what
it is made of, each lançamento editable there. `figureSections()` (`selectors/spendingFigures.ts`)
builds the lines from the same selectors as the number, and its test checks they always add up to it:
change how a figure is counted and change it there too. "Sobrou para avulsos" lists salary − planned −
savings − caixinhas. "Não rastreado" opens only when it is above 0.

**Search** — the Transações list has a search box (name + comment, every word,
accent-insensitive via `normalizeName`). While it's non-empty it searches ad-hoc
expenses across **all** months, not just the selected one, and shows the match count
and total. Clearing it returns to the month view.

## Estornos (refunds)

"Estornar" records money back from a cancelled purchase, all of it or part, on the day it came back.

- **Data**: an estorno is an entry of its own: a paid avulso with a **negative** `plannedAmount` /
  `actualAmount`, dated the return day, `refundOf: <purchase id>`, sharing the purchase's name, category,
  card, wallet and `addedBy`. The purchase is not changed. So every sum of amounts nets out by itself, in
  the month of the return: the account gets it in Resto, a wallet in its balance.
- **Store**: `refundEntry` / `updateRefund` (never more than what is left). Editing the purchase updates
  what they share; deleting or un-paying it deletes its estornos; an estorno can't be un-paid or moved.
  `canRefund` (`selectors/refundSelectors.ts`): anything paid, except a fatura, a wallet transfer, a
  parcela (refund the purchase) and another estorno.
- **Card** (`caixinhaSelectors.cardRefunds`): the credit starts in the fatura open on the return day. A
  parcelado purchase's parcelas still to come are cancelled first, each in its own fatura; the rest is
  credit, rolling to the next faturas when it is more than the charges. The limit comes back at once,
  and caixinha money reserved for the cancelled part is livre. An automatic fatura goes down with it; a
  typed amount never does (same rule as § Credit Cards). mcp-server's `financeRules.js` has a port.
- **Reports**: anything that counts, averages, ranks or suggests purchases must skip `refundOf`; anything
  that can't be negative nets it (`moneyFlowSelectors.netRefunds`; what is left from an earlier month's
  purchase shows as money in). The Extrato shows it as money in.
- **UI**: `components/refund/`: `RefundButton` (any row), `RefundBadge`, `RefundModal` (also opened by
  `QuickExpenseForm` / `EntryForm` for an entry with `refundOf`).

## Money flow (Dashboard + Gastos avulsos → Análise)

"Where did the money go", drawn as an animated flow. One tree from
`selectors/moneyFlowSelectors.ts` (unit-tested) feeds the Sankey, the waterfall and the
sunburst, so the three always agree:

    inflows (Salário recebido | Resgate · <carteira> | Faltou)
      → Entradas → Gastos → categoria → subcategoria → nome
                 → Poupança → each savings wallet
                 → Sobra

- **Period/basis** (`components/flow/FlowPeriodPicker.tsx`): Mês (the header's month) /
  Ano (any year with data, `yearsWithData`) / Tudo, and Real / Planejado. On the
  Dashboard both live in the query string (`?flow=2026|all&basis=planned`).
- **Real**: income = `actualSalary` (received only); spending = **by purpose**
  (`spendCounter`: card purchases in their category, a parcelado one by its parcelas, faturas count 0);
  savings = `walletMonthActual` per wallet (sync for connected wallets, else the log —
  same reading as Poupança). **Planejado**: `plannedSalary`, planned board entries
  (parcelas included; no avulsos or faturas), `MonthlySaving.plannedAmount`.
- **Always balances**: a wallet that netted negative becomes a "Resgate" inflow, and
  overspending becomes a "Faltou" inflow. Because spending is by purpose, Sobra can differ
  from the Resto card (cash out) — the card says so.
- Siblings under 2% of their parent fold into "Outras (n)" (`foldSmall`); subcategories
  get shades of the category colour (`shade`).
- `components/flow/MoneySankey.tsx` — d3-sankey layout, own React SVG. Links draw in
  column by column (`pathLength=1` + dashoffset), then a dashed "stream" keeps flowing;
  hover highlights the whole path with a tooltip; clicking a category opens a focus view
  (category → subcategorias → nomes). `MoneyWaterfall` (Recharts ranged bars, click a
  category = same focus), `SpendingSunburst` (d3 partition, click to zoom, tweened).
  Composed by `MoneyFlowSection` (Dashboard) and `AvulsoFlowSection` (avulsos tree via
  `avulsoFlow`, sunburst, `SpendingHeatmap` month calendar / year week grid + average per
  weekday, `avulsoByDay`).
- Animations in `components/flow/flow.css`, all off under `prefers-reduced-motion`;
  `hooks/useCountUp.ts` (moved from garage) counts the KPI chips up.

## Expected vs. actual chart (Dashboard)

`ExpectedVsActualChart.tsx` + `dailyExpectedVsActual()` in `monthSelectors.ts` plot
three day-by-day lines for the viewed month — **Esperado** (a planned-board entry's
`plannedAmount`), **Real** (its `actualAmount`), and **Avulsos** (ad-hoc spending,
which has no "expected" counterpart since it was never planned). The hard problem
this solves: a planned entry has no day-level date until it's paid (only an optional
`dueDayOfMonth`, which is a reminder, not a commitment) — so every point on this
chart is keyed by `paidDate`, the one date a settled entry reliably has. Unpaid
entries simply don't appear; there's no attempt to project where they'd land. This
means the chart tracks **payment days**, not a running balance — days with nothing
paid sit at zero on all three lines, which is expected, not a gap in the data.

Weeks are drawn behind the lines: each Sat–Sun is a faint violet band, its day numbers
are bold violet on the axis, every week starts at a dashed hairline with a "Sem N" label
on top, and the tooltip says "Dia 8 · dom · semana 2". When the chart shows the current month, today is a dashed blue column with its day number in a filled blue pill (tooltip adds "· hoje"). Weeks are **Monday-start**
(`utils/monthWeeks.ts`, unit-tested) so a weekend is never split across two weeks; a
partial first/last week still counts. The X axis is numeric (`domain [0.5, days+0.5]`)
so a band covers whole days — on a category axis it would start and end at day centres.

## Orçamento page (`/budget`)

Two parts, one selection. `Budget.tsx` holds the year and the picked categories.

- **"Para onde vai o dinheiro"** (`WhereMoneyGoes.tsx`, data from `spendingYear()` in
  `selectors/spendingYear.ts`): the biggest category, the most expensive month and what drove it,
  the category growing most (last 3 finished months against the 3 before), the year month by month,
  and the categories ranked. One colour: length is the amount, the name is the category. Picking a
  category redraws the month bars for it **and** filters the months below (it replaced the filter
  chips); picking a month ranks that month against each category's average. Averages use finished
  months only. A year with nothing spent shows the plan. Folded behind a button on phones.
- **The months** (`MonthList.tsx`): one row per month, opened in place into `MonthDetail`, with the
  whole year first. Totals come from `budgetYearTotals()` (`selectors/budgetYear.ts`): a month with
  no salary set has no Resto and stays out of the year's Resto too. With a filter on, "Gasto" and
  "Pago" are those categories; the dimmed columns are still the whole month.

The panel counts by purpose (`spendCounter`), the months by cash out, so their totals differ when
cards are used. It agrees with Insights → Categorias.

## Monthly insights (`/insights` → "Mensal" tab, default)

The Insights page's primary view is month-scoped, not year-scoped — it exists to answer
"where did this month's money actually go" rather than to plot long-range trends (that's
what the **Anual** tab, and `yearOverviewSelectors.ts`, are for). Three
cards, all driven by a `(year, month)` pair with its own prev/next nav in the page
header (independent of the Anual tab's year selector, though they share the same
`year` state — flipping months across a year boundary updates it, same pattern as
`Dashboard.tsx`'s prevMonth/nextMonth):

- **"Para onde foi o salário"** (`SalaryFlowBar.tsx`) — a single proportional bar
  fed straight from `monthResto()` (`src/selectors/monthSelectors.ts`, the same
  function the Dashboard and MonthList use), so it never re-derives salary
  math. Segment values are picked to always sum exactly to `effectiveSalary`: once
  actual salary has landed, segments use the "paid so far + still due" figures
  (`paidOrPlanned`/`paidOrPlannedSavings`, matching how `realResto` itself is
  computed); before that, they use the plan (`planned`/`plannedSavings`, matching
  `projectedResto`'s own math) — mixing the two would make the segments not add up
  to the bar's own total. If real spending+savings+avulso exceeds salary (negative
  `resto`), there's no leftover segment to make it balance, so the bar scales
  against total outflow instead and a separate red "Estourou o salário" line calls
  out the overshoot amount.
- **"Planejado vs. real por categoria"** (`CategoryPlannedVsActual.tsx`, fed by
  `categoryMonthStats()`/`subcategoryMonthStats()` in `insightSelectors.ts` — the
  latter is the primary implementation, `categoryMonthStats()` just sums it up per
  category) — one row per category: a light "planned" track behind a colored
  "actual" bar (blue = paid from the planned board, amber = ad-hoc/avulso spending
  appended after it), both at the same global scale across all rows, so a category
  that blew its budget visibly sticks out past its own track. This is the one place
  in the app that shows planned-board spending and avulso spending combined per
  category — everywhere else they're tracked completely separately (see
  `monthSelectors.ts` `countableEntries`/`plannedBoardEntries` vs
  `quickExpenseSelectors.ts`). A category with more than one subcategory group gets
  an expand chevron (state owned locally, same pattern as `Categories.tsx`) showing
  the same bars one level down, scaled independently per category rather than
  globally. Clicking any category/subcategory name (dotted underline, same
  affordance as `Categories.tsx`) opens `CategoryEntriesModal` scoped to this one
  `(year, month)` — see below.
- **"Comparado ao mês anterior"** (`CategoryMonthTrendList.tsx`, fed by
  `categoryMonthTrend()` in `insightSelectors.ts`) — every category's real total
  (paid-planned + avulso) this month vs the previous one, sorted by biggest absolute
  change first, arrow-and-percent styled with spending UP as red and DOWN as green
  (opposite of a stock ticker, since less spending is the good direction here).
  `deltaPct` is `null` when the previous month was zero (nothing to compute a
  percentage against) — rendered as the raw R$ delta instead.

`CategoryEntriesModal.tsx` (`src/components/categories/`) is shared between two
callers with different scoping: `Categories.tsx` opens it with no `year`/`month` on
`EntriesTarget` (shows every lançamento ever, any month — used to browse
category/subcategory usage before deleting/transferring), while
`CategoryPlannedVsActual.tsx` sets both, so `matching` filters down to that one
period. Every ad-hoc ("Avulso") row gets a 📅+ button (`CalendarPlus`) that opens
`EntryForm` pre-filled — via its `initial` prop, not the `entry` prop, so it's
creating a new planned entry rather than editing the ad-hoc one — for the *next*
calendar month, with the same name/category/subcategory and the ad-hoc amount as a
starting point the user can still correct before saving. This is how an ad-hoc
expense that turned out to be recurring (e.g. "Mercado" logged avulso three months
running) gets promoted onto next month's planned board without retyping it.

## Category insights (`/insights` → "Categorias" tab + `/insights/category/:id`)

Answers "how is Mercado/Restaurantes/Carro actually trending, and why", which neither
neighbouring tab does: **Mensal** shows every category for one month (a snapshot,
no history) and **Anual** plots a whole calendar year (no month-over-month read,
and it resets every January). Two levels:

1. **The grid** (`CategoriesTab.tsx`, the Categorias tab) — ranked `CategoryStatCard`s
   over a 6/12-month trailing window ending at the header's month. **Clicking a card
   navigates** to that category's page. It used to render a `CategoryDetail` panel
   *below* the whole grid, which meant scrolling past every card to reach a panel that
   showed only 6 subcategories and 6 lançamentos; that panel is gone.
2. **The category page** (`pages/CategoryInsights.tsx`, route
   `insights/category/:categoryId`) — the deep dive, see below.

**Counting is "by purpose", not "by cash out"** (`selectors/categorySpend.ts`, shared by
the grid's `categoryPeriodStats()` and the page so card and page agree). The rest of the
app (`countableEntries` — Resto, Mensal, Anual, hub card) counts the fatura and skips card
charges; that's right for "what left the account" but means a dinner paid by card never
showed under Restaurantes. Here, per `entryKind()`:
- `fatura` (`linkedCreditCardId`) → 0: it pays for purchases already counted elsewhere.
  So a category holding faturas (e.g. Dívidas) shows a smaller total here than in Mensal.
- a fatura's account payment (`faturaCardOf`, the usual kind) → only the part its logged charges
  don't explain (`itemisedFaturas()` in `caixinhaSelectors.ts`); the charges count in their own
  categories. Plans are netted the same way.
- `parcelado` (a card purchase split into parcelas, `purchaseInstallmentPlanId`) → 0, and each
  `parcela` of it → its amount, planned and spent, in the month of the fatura that carries it, once
  that month has started. A yearly subscription in 12x costs a twelfth a month, not all of it in
  December (it used to count in full on the day it was bought). An estorno cancels the parcelas still
  to come, so those count less and only the rest is money back (`cancelledByRefunds`). A purchase
  whose parcelas are gone counts itself. Gastos avulsos and the Garagem still show the whole purchase
  on its day: they answer "what did I buy", not "what does a month cost".
- `avulso` → always counts. `cartao` (planned card charge) → counts once its month has
  started, since nobody ticks card charges paid. `planejado` → what's been paid,
  partial payments included.

Faturas and parcelado purchases are still *listed* on the page (dimmed, "fatura · não conta" /
"parcelado · conta mês a mês"), just never summed. Callers use `spendCounter(entries, today, cards)`
(`kind`/`spend`/`plan`), always with every entry, not one month's.

### Grid details
- **Ranking** is by window spend, biggest first (measured, not a hardcoded list). "Maior
  variação" re-sorts by absolute month-over-month change — what surfaces the category
  that needs attention rather than the one that's merely large (rent always wins on
  value, never on variação). Top 6, "Mostrar todas" expands.
- **`CategoryStatCard`** — this month's total, delta chip, div sparkline (not Recharts:
  a dozen `ResponsiveContainer`s would each bring a resize observer for six
  rectangles), window average, share of the month, "Abrir análise →" on hover. The chip
  has three states beyond a percentage: `novo` (nothing last month), `0%`, `—`.

### Category page
State in the URL: `?ym=2026-11&w=12` (`utils/yearMonthParam.ts`); default is the current
month and **12** months, switchable 6/12/24. The Insights page itself now keeps its tab
and month in the query string too (`/insights?view=categories&ym=…`), so the page's back
link and the browser back button land on the same tab and month — they used to reset to
Mensal/today. `RouteBridge` persists the path only, so after a hub refresh the page
reopens on the right category at the default month.

**The window starts at the category's first lançamento**, not blindly N months back: months
before it weren't "R$ 0", nothing was tracked there yet, and counting them as zeros
dragged the average down and invented a rising trend (it did, on the seed data).

Top to bottom, so the useful part is on screen without scrolling:
- **Sticky header** — back link, the category name *is* the switcher (a native select
  laid invisibly over the heading, options ranked like the grid), window, month nav.
- **KPI strip** — the month (Δ vs previous), média/mês, total, maior mês, lançamentos +
  ticket médio, planejado vs usado.
- **"O que mudou"** — `categoryInsights()`, ≤5 sentences, each only when it says
  something: vs the average of the *previous* months (the selected one excluded, so it
  doesn't dilute its own baseline; "mês em andamento" when it's today's month); run-rate
  projection for the current month; plan vs real; the subcategory (or, with one
  subcategory, the name) that drove a ±15% month; least-squares trend over the
  *complete* months, only when it moves >15% of the average; one name dominating the
  month (skipped when it's the driver already named); recurring names (≥75% of months);
  names new this month.
- **Mês a mês** (`category/CategoryMonthBars.tsx`) — stacked by subcategory in steps of
  the category's own colour (`stackStyle.ts`, top 5 + "Outras"), dashed average, dashed
  plan line. Clicking a month scrolls the transaction list to it and opens it.
- **Subcategorias** (`SubcategoryPanel.tsx`) — doubles as the chart legend; clicking one
  filters the whole page (KPIs, insights, chart, names, list).
- **Por nome** (`NameTable.tsx`) — grouped by `normalizeName`: este mês, total, count,
  ticket médio, frequency (months present / window). Clicking filters the list.
- **Transações** (`CategoryTransactions.tsx`) — every lançamento of the window, by month,
  newest first, month headers with total and Δ vs average, collapsible. Search (name +
  comment, accent-insensitive), Todos/Avulsos/Planejados/Cartão, sort by date or value.
  Rows are editable in place: pay (○/◉/✓, planned/card/fatura only), edit, delete, and
  "planejar para o mês seguinte" for avulsos.

Editing goes through **`components/budget/useEntryEditor.tsx`**, the one place a
lançamento list gets its edit (QuickExpenseForm vs EntryForm) / pay (PayModal) / delete
(ConfirmDeleteEntry) / promote modals. `CategoryEntriesModal` uses it too. It looks the
entry up by id on each render, so a modal never edits the stale copy a row was holding.
Never wire a pay button on an avulso to it: `pay()` on a paid entry un-pays it.

Selectors: `selectors/categoryDeepDiveSelectors.ts` (unit-tested). `categoryTxns()` tags
every entry with `kind`/`spend`/`counted`/`slot` once; `monthSeries`,
`subcategoryBreakdown`, `nameBreakdown` and `categoryInsights` all work on its output, so
the page filters once and everything describes the same slice. `trailingMonths()`
(`insightSelectors.ts`) handles the year rollover. `categoryPeriodStats()` does one pass
bucketed into month slots rather than one scan per month.

## Annual insights (`/insights` → "Anual" tab)

Rebuilt because the old tab (a 20-slice donut in the categories' own colours, a
duplicate table, two charts with hard-coded light grid colours) couldn't answer
"which category takes how much": three near-identical blues, and the tooltip
showed only a number. Data comes from `src/selectors/yearOverviewSelectors.ts`
(unit-tested), which also fixed the old selectors' counting: they summed every
entry, so a card purchase **and** the fatura paying it both counted, avulsos were
missing, and "média mensal" divided the plan by 12. Now: `countableEntries` +
`realSpend` (same rules as the rest of the app), averages over months that have
started, and "guardado" read through `walletMonthActual` (the Poupança grid's
sync-aware rule) — computed in `Insights.tsx` and passed in as `savedByMonth`.

- **KPI row** — salário (+ recebido até agora), gasto real (% of salary, plan),
  guardado (% of plan), gasto médio por mês (+ the peak month).
- **Mês a mês** (`YearMonthChart`) — real spending (blue) drawn *over* a ghost
  bar of the plan, same width (`barGap = -BAR`), salary as a line on the same
  axis. Current month banded. **Clicking any month opens it in Mensal**
  (`openMonth`). Tooltip: salário, planejado, gasto real, acima/abaixo do plano,
  guardado, sobra.
- **Sobra por mês** (`YearRestoChart`) — salary − spending − savings, green/rose
  around zero; future months are the plan, faint. Started months use the
  Dashboard's "Resto · Real" rule (settled where settled, plan where still open),
  except savings come from `savedByMonth`. Replaced "Salário vs Gastos".
- **Por categoria** (`CategoryYearList`) — ranked horizontal bars, one hue, name +
  amount + share on every row, so no colour has to be decoded. Top 8, the rest
  behind "Mostrar mais". Click a row → 12 monthly columns (click one for that
  month's lançamentos), subcategories, "Ver lançamentos do ano"
  (`CategoryEntriesModal` with `year` only). Realizado/Planejado toggle drives
  this and the next chart. Replaced both the donut and the detail table.
- **Categorias ao longo do ano** (`CategoryTrendChart`) — stacked, top 6 +
  "Outras". Legend chips: hover fades the others, click focuses one category
  alone with its average line; the dropdown reaches folded ones. Tooltip lists
  every segment of the month by size with its share. Categories keep their own
  colours so they match the rest of the app.
- **Poupança acumulada** (`SavingsYearChart`) — cumulative real savings vs the
  dashed cumulative plan; tooltip per wallet and ahead/behind plan.

All of them share `components/insights/chartTheme.ts` (`useChartTheme()`, theme-
aware solid hairline grid) and `ChartTooltipCard.tsx`.

## Reports (`/insights` → "Relatório" button)

`ReportModal.tsx` lets the user pick a year plus any subset of that year's months
(single month, an arbitrary multi-month selection, or the whole year via "Ano
inteiro") and downloads a semicolon-delimited CSV built by
`src/utils/reportExport.ts`'s `generateReportCSV()`. Semicolons + comma decimals
(`1500,50`, no thousands grouping) match pt-BR Excel's default locale so the file
opens correctly without an import wizard; a leading BOM keeps accented characters
intact. One file, four sections (blank-line separated, each with its own header
row): **Resumo mensal** (one row per selected month — planned/received salary,
planned/paid spending, avulsos, planned/paid savings, Resto — via the same
`monthResto()` used everywhere else, plus a TOTAL row), **Gastos detalhados** (every
`MonthlyEntry` in the selected months, tagged with a Tipo derived from which
optional field is set — Avulso/Fatura cartão/Cartão/Imposto (previsto)/Parcelamento/
Recorrente/Planejado, in that priority order), **Poupança** (every `MonthlySaving` in
range), and **Totais por categoria** (aggregated planned/paid across the whole
selection, excluding credit-card-linked entries — same `countableEntries` rule as
the rest of the app, to avoid double-counting a card's bill against its own
tracked charges).

## Advisor (`/advisor`)

`selectors/advisorSelectors.ts` (pure, tested) computes the findings for free: where the month is
heading (`monthForecast`), the plan against the last three finished months (`planChecks`), spikes,
creeping categories and repeated small spends. The Dashboard shows the two most urgent
(`AdvisorStrip`). `financeFacts()` packs the same figures in reais for the AI review and questions
(`src/ai/`, `ai-server/CLAUDE.md`): totals by category and month, never banks or debts.

## Backup (`/insights` → "Exportar"/"Importar")

A full backup of **every** persisted store (table above), `version: 2`.
- Downloads (JSON backup and CSV report) go through `src/utils/downloadBlob.ts`, which
  attaches the anchor to `document.body` for the click and revokes the object URL
  after a 1s delay — revoking synchronously after `click()` can cancel the download in
  Safari/Firefox.
- `src/utils/exportImport.ts` (pure): `buildExportPayload`, `exportToJSON`,
  `readImportFile`, `validateImport(json)` → `{ ok: true, data } | { ok: false, error }`
  (PT-BR message, shown as-is), and `describeImport(data)` for the confirm text.
- `src/store/backup.ts`: `snapshotStores()` / `applyImport(data)` — the only place that
  touches the stores; uses plain `setState` so e.g. installment re-sync doesn't fire.
- `Insights.tsx` `handleImport`: parse → validate (alert on error) → `window.confirm`
  listing what gets replaced vs. kept → apply. Nothing is overwritten before confirm.
- Old v1 files (only entries/monthConfigs/savings, or also categories/templates)
  still import: `entries` + `monthConfigs` are required, every other section is
  optional and a **missing section leaves that store untouched**. That's also why
  adding a store (most recently `shoppingItems`) doesn't need a version bump — an older v2
  file simply leaves that one alone. Adding a store means four edits in lockstep:
  `ExportSections`, `SHAPES`, `describeImport`, and both halves of `store/backup.ts`.

---

## Data safety — why the data can't silently vanish again

On 2026-10-13 a month of entries (all of October's avulsos, most of September's) was
lost. The cause: a `git stash -u` run from another app's session reverted *every* app
in the monorepo for ~20 s while this app's dev server and a Chrome tab were live. The
old code saw a stored `version: 1` it had no migration for, discarded it, and saved its
own near-empty state over it. Browser storage was the only copy. Four independent
layers now exist; **don't remove or weaken any of them**:

1. **Disk backups, outside the browser and the repo** (`server/backupStore.ts`,
   `server/backupPlugin.ts`, wired in `vite.config.ts`). The dev/preview server exposes
   `GET/POST /__backups[/<name>]`; files land in `~/.financa-backups` (override with
   `FINANCA_BACKUP_DIR`), mode 0600. Same-origin/loopback only (`isTrustedRequest`).
   In production (orbitos.live) the same middleware runs in `deploy/backup-server`,
   with `createBackupMiddleware(dir, ['finance.orbitos.live'])` adding that one hostname
   to the loopback ones; files land in `/opt/orbit/data/backups/finance` on the server.
   - An **empty state is never stored** (it must never be what a restore offers) and
     data identical to the newest file is skipped.
   - **Pruning keeps the fullest, not just the newest:** the newest 40, each of the
     last 120 days' fullest file, and the 3 fullest ever. Recency-only pruning would
     let a wipe push the good copies out. Tests pin this (`backupStore.test.ts`).
2. **The app saves to it continuously** (`src/store/autoBackup.ts`, mounted by
   `components/backup/AutoBackup.tsx`): 3 s after opening, 15 s after the last change,
   every 5 min as a heartbeat, and when the tab is hidden. The sidebar footer's
   `BackupStatusBadge` shows green/"Backup há N min", or **amber "Backup inativo"** when
   the endpoint is missing — e.g. the dev server runs a `vite.config.ts` without the
   plugin. Unknown URLs get Vite's index.html with status 200, so `backupClient` treats a
   non-JSON answer as "unavailable", not success.
3. **Shrink guard in the storage itself** (`src/utils/guardedStorage.ts`): every
   persisted store writes through `guardedStorage` (identical format to plain
   localStorage — same `{state, version}` JSON). A save that takes a store with ≥20 rows
   to ≤50% of them first keeps the old value in `<key>.rescue` (never replaced by a
   *smaller* copy) and raises `finance-data-alert`. `DataGuardBanner` (top of `Layout`)
   shows it with **Restaurar cópia** (`store/dataGuard.ts → restoreFromRescue`, rehydrates
   the live store) / **Foi de propósito**. It never blocks the write — a user can delete
   a lot on purpose — it makes the loss recoverable and noticed. **A new persisted store
   must use `storage: createJSONStorage(() => guardedStorage)` and be added to `GUARDED`
   in `store/dataGuard.ts` and `ALL_STORES` in `store/backup.ts`.**
4. **Restore UI:** Insights → **Backups** (`?backups=1`, also linked from the badge and
   the banner) lists disk backups and restores one through the normal validated
   `applyImport` path, saving the current state as a backup first so a restore can be
   undone. Manual JSON import does the same pre-save.

5. **Store edits reload the page in dev** (`server/storeReloadPlugin.ts`). Hot-swapping a
   `src/store/*.ts` or `src/migrations/*.ts` module left two instances of a store: the UI
   moved to the new one, but the auto-backup kept snapshotting the old one and the server
   answered "unchanged". On 2026-12-13 the disk copy fell 30 lançamentos behind while the
   badge was green. A full reload keeps one instance.

What this does **not** cover: a revert makes the guard code itself disappear too, so
while old code runs only layer 1 (on disk, written earlier) protects you. That is why the
disk copy is the one that matters most — and why `git stash`/`reset`/`checkout`/`clean`
must never be run from the monorepo root (see the root CLAUDE.md) while the apps are up.
To recover by hand: copy a file from `~/.financa-backups` and use Insights → Importar.

---

## Notable files

| File | Purpose |
|---|---|
| `src/components/dashboard/ExpectedVsActualChart.tsx` | Day-by-day Esperado/Real/Avulsos line chart — see § Expected vs. actual chart above |
| `src/components/insights/SalaryFlowBar.tsx` | Single proportional bar: where the month's salary went — see § Monthly insights above |
| `src/components/insights/CategoryPlannedVsActual.tsx` | Per-category planned-track-vs-actual-bar list for one month — see § Monthly insights above |
| `src/components/insights/CategoryMonthTrendList.tsx` | Per-category real-spend delta vs the previous month — see § Monthly insights above |
| `src/components/insights/CategoriesTab.tsx` | "Categorias" tab: ranked card grid + window/sort controls; a card click opens the category page — see § Category insights above |
| `src/components/insights/CategoryStatCard.tsx` | One category's month total, delta chip and div-based sparkline — see § Category insights above |
| `src/pages/CategoryInsights.tsx` | `/insights/category/:id` — one category in depth: KPIs, insights, stacked trend, subcategories, por nome, every lançamento editable — see § Category insights above |
| `src/components/insights/category/` | The page's parts: `CategoryMonthBars`, `SubcategoryPanel`, `NameTable`, `CategoryTransactions`, `stackStyle` |
| `src/selectors/categorySpend.ts` | "By purpose" counting rule (`spendCounter`) shared by the grid, the category page, Orçamento, the money flow and the advisor |
| `src/selectors/categoryDeepDiveSelectors.ts` | Category page data: transactions, month series, subcategory/name breakdowns, generated insights |
| `src/components/budget/useEntryEditor.tsx` | Shared edit/pay/delete/promote modals for any lançamento list |
| `src/components/categories/CategoryEntriesModal.tsx` | Lançamento list for a category/subcategory — all-time or one period, plus "promote avulso to next month" — see § Monthly insights above |
| `src/components/budget/EntryForm.tsx` | Planned-entry create/edit modal; `initial` prop prefills a new entry without editing one (used by the promote-avulso flow) |
| `src/components/shared/FloatingActions.tsx` | Scroll-triggered bottom-right action buttons — see § UX conventions above |
| `src/components/categories/DuplicateSubcategoriesBanner.tsx` | Live (not migration-based) warning on `/categories` for any subcategory name shared by 2+ categories, with a one-click merge — see below |
| `src/utils/fxRates.ts` | Live reais-per-unit rates + localStorage cache, plus `suggestedBRL()`/`isBRLCorrection()` — the rules keeping a movement's two amounts independent; see § Savings wallets in another currency |
| `src/hooks/useFxRates.ts` | Shared FX hook: cached-first, refetches when stale |
| `src/utils/reportExport.ts` | Builds the CSV report content — see § Reports above |
| `src/components/insights/ReportModal.tsx` | Year + multi-month picker that triggers the CSV report download |
| `src/components/insights/DailySpendingChart.tsx` | Day-by-day stacked spending chart for one month, custom per-entry tooltip — see § Ad-hoc spending analysis above |
| `src/selectors/quickExpenseSelectors.ts` | Ad-hoc spending groupings — by name, category, subcategory, day |
| `src/components/budget/MonthDetail.tsx` | What an open month row shows: the Resto sum, category grouping, sort, filter |
| `src/components/budget/EntryTableRow.tsx` | `<tr>` row inside MonthDetail table |
| `src/components/budget/EntryRow.tsx` | Card row used in Dashboard "A pagar" list |
| `src/components/budget/PayModal.tsx` | Confirm-payment modal — full or partial, single dynamic-label button |
| `src/components/budget/MonthList.tsx` | Orçamento's list of months: year line + one expandable row per month |
| `src/components/budget/WhereMoneyGoes.tsx` | Orçamento's top panel: three insights, month bars, ranked categories |
| `src/components/dashboard/DashboardSummary.tsx` | 4-card summary: salário / gastos / poupança / Resto |
| `src/components/dashboard/SalaryModal.tsx` | Itemized salary receipts + optional Investment sync; `utils/salarySync.ts` blocks a synced receipt with no real USD amount (e.g. rate fetch failed) and shows an inline message instead of saving/posting |
| `src/components/savings/GoalProgressCard.tsx` | One goal's all-time progress, pace and ETA — see § Savings goal progress above |
| `src/components/savings/GoalDetailModal.tsx` | Goal drill-down: cumulative chart with target line + dashed projection, per-wallet split — see § Savings goal progress above |
| `src/components/savings/GoalForm.tsx` | Create/edit a savings **wallet**: name, colour, and which Investment-app wallets it's connected to |
| `src/components/savings/TargetForm.tsx` | Create/edit a **goal**: target amount + which savings wallets fund it |
| `src/components/savings/SavingMovementsModal.tsx` | Per (goal, month) deposit/withdrawal log with running totals — see § Savings movements above |
| `src/selectors/goalProgressSelectors.ts` | `goalProgress()` / `goalWalletTotals()` — all-time contributed across a goal's wallets, pace over a 6-month window, months-to-target and ETA |
| `src/components/installments/InstallmentForm.tsx` | Create/edit installment plan modal |
| `src/components/templates/TemplateForm.tsx` | Recurring template form with fixed/variable amount toggle |
| `src/components/credit-cards/CreditCardForm.tsx` | Create/edit `CreditCard` modal |
| `src/pages/Payments.tsx` | Subtab shell for Cartões/Parcelamentos/Recorrentes; active subtab lives in `?tab=` — see § Pagamentos above |
| `src/components/payments/CardsTab.tsx` | Per-card fatura with the itemised-vs-unlogged gap + that card's parcelamentos — see § Credit Cards above |
| `src/components/payments/InstallmentsTab.tsx` | Plans grouped into vence este mês / em andamento / não começaram / quitados — see § Pagamentos above |
| `src/components/payments/RecurringTab.tsx` | Templates split into Contas fixas vs. Assinaturas — see § Pagamentos above |
| `src/pages/Shopping.tsx` | Lista de compras: quick add, need stats, planner, bought/link flow — see § Lista de compras above |
| `src/selectors/shoppingSelectors.ts` | `shoppingSummary` / `needByCategory` / `planBasket` / `entryMatchCandidates` — see § Lista de compras above |
| `src/pages/Debts.tsx` | Dívidas overview: totals, per-debt progress, payoff ETA, payment log — see § Dívidas above |
| `src/components/debts/DebtForm.tsx` | Create/edit a `Debt`: total, já pago antes, and which category/subcategory + installment plans pay it |
| `src/selectors/debtSelectors.ts` | `debtPaymentEntries()` / `debtProgress()` / `debtsSummary()` — see § Dívidas above |
| `src/pages/Garage.tsx` | Garagem page — see § Garagem above |
| `src/selectors/caixinhaSelectors.ts` | Fatura identification (`faturaCardOf`, `paysCardId`), fatura contents (`faturaCharges`), reservations, `caixinhaPlan` (how much to take per fatura) and `caixinhaFlowByMonth` (what Resto subtracts) — see § Caixinhas de fatura |
| `src/components/caixinhas/` | Caixinhas tab, card, Dashboard strip, forms, `useCaixinhaActions` |
| `src/hooks/useCaixinhaFlow.ts` | `useCaixinhaFlow()` → `(year, month) => CaixinhaMonthFlow` for every `monthResto` caller; `useCaixinhaPlan()` → `{plan, flow}` |
| `src/store/vehicleBudgetLink.ts` | Vehicle expense ↔ budget avulso link (create/update/unlink) |
| `src/selectors/vehicleSelectors.ts` | Odometer, next revision, cost summary, fuel km/L |
| `src/components/garage/` | Animated hero + HR-V/moto SVGs, cards, charts, forms |
| `src/pages/Taxes.tsx` | Receita Federal predicted-vs-paid year table — see § Taxes above |
| `src/selectors/taxSelectors.ts` | Tax prediction/rate math + `yearlyTaxSummary()` + backtested accuracy for the Taxes page |
| `src/selectors/taxForecast.ts` | Pure effective-rate forecast (floor at last paid, Holt trend, self-tuned + bias-corrected) and its backtest |
| `src/components/shared/ParentBridge.tsx` | Pushes `income-history`/`summary` to the hub when embedded, and replies to the hub's `request-income-data` with a fresh `income-history` |
| `src/components/shared/HobbyBillsBridge.tsx`, `src/store/hobbyBills.ts` | Payments made by, or followed by, a hobby in Goals: templates with id `hobby-*`. Checks and applies the orders, tells Goals the payments. Past and paid months are never changed; `hobbyBills.contract.store.test.ts` runs it against goals-tracker's real code. Root CLAUDE.md § Hobbies ↔ Finance |
| `src/selectors/hubSummarySelectors.ts` | `financeHubSummary()` — the pure `summary` payload; `resto` comes from `monthResto()` (matches the Dashboard) and overdue/due exclude card charges/faturas like `DueThisMonth` |
| `src/utils/orbitHub.ts` | postMessage trust boundary: `postToHub(msg)` (posts only to the hub origin, never `'*'`; no-op standalone) and `isFromHub(e)` (every `message` listener returns early without it). Hub origin `http://localhost:5176` / `127.0.0.1:5176`, override with `VITE_HUB_ORIGIN` |
| `src/components/shared/RouteBridge.tsx` | Outbound-only: pushes `orbit:route` to the hub on navigation |
| `src/components/shared/InvestmentSavingsListener.tsx` | Receives `savings-contributions` from investment-tracker — see § Investment sync above |
| `src/selectors/` | Pure functions for totals, due-items, chart data — never stored |
| `src/seed.ts` | One-time data seed from Excel spreadsheet |

## Cross-app communication

This app is embedded in `hub` and talks to it (and, via the hub, to
`investment-tracker`) over `postMessage`. Full protocol details, message shapes, and
known gotchas live in the root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` — read
that before adding or debugging any of this. Every send goes through `postToHub()` and
every listener checks `isFromHub(e)` (`src/utils/orbitHub.ts`) — never post with `'*'`.
Quick pointers into this app's own code:

- `ParentBridge.tsx` sends `income-history` and `summary` (source: `'finance-tracker'`)
- `RouteBridge.tsx` sends `orbit:route` (source: `'orbit-finance'` — **note the
  different source string from ParentBridge**, a real inconsistency, not a typo)
- `useTheme.ts` sends/receives `orbit:theme` (source: `'orbit-finance'`)
- `SalaryModal.tsx` sends `salary-receipt` (source: `'finance-tracker'`) only when its
  "Sincronizar com o app de Investimentos" checkbox is checked and `window.parent !==
  window`; no-ops standalone
- `ParentBridge.tsx` also listens for `request-income-data` (source: `'orbit-hub'`) and
  replies with a fresh `income-history` broadcast — covers the case where
  investment-tracker's income-sync modal opens before the hub has a cached copy to
  reply from directly (see root CLAUDE.md § salary/income sync)
- `InvestmentSavingsListener.tsx` receives `savings-contributions` (source:
  `'orbit-investment'`) — see § Investment sync below for the full payload shape and
  what it's used for. Sends `request-savings-data` (source: `'finance-tracker'`) once
  on mount to cover the case where Investment pushed before this app was listening.

### Investment sync — linking a savings goal to a real wallet

`InvestmentSavingsListener.tsx` receives a `savings-contributions` payload shaped
`{ months: SyncedMonthSavings[], wallets: SyncedWallet[] }` (relayed by the hub from
investment-tracker's `SavingsBridge.tsx`) and mirrors it into `investmentSavingsStore`
(`months` keyed by `'YYYY-MM'`, replaced wholesale on every sync; `wallets` is the
Investment app's current non-hidden wallet list, `{id, name}[]`).

A `SavingGoal` can optionally set `linkedWalletIds` (picked from that same `wallets`
list, via a checkbox list in `GoalForm.tsx`) to tie it to one *or more* Investment-app
wallets — e.g. linking a "Reserva" goal to a Nubank emergency-fund caixinha, or
pointing one "Investimentos" goal at both a broker and a bank so they accumulate
toward the same number. `Savings.tsx`'s `investedForGoalMonth()` sums that month's
`byDestination` entries whose `walletId` is in the list, across every asset class each
wallet holds (a wallet isn't restricted to one). Each grid cell shows **one number,
the month's real result** (net, regardless of the year summary's Depósitos/Líquido
toggle) with a small `⇅ N` badge counting the transactions behind it. A connected
wallet reads it from the sync (`walletMonthFlow()`, `goalProgressSelectors.ts` — the
same one-source rule as goal progress), falling back to its own movement log only for
a month the sync has nothing for. Clicking opens `SavingMovementsModal`, which shows the
synced transactions read-only ("App de Investimentos": date, wallet, note) above the
hand-kept log ("Registrado aqui"). The planned amount stays in the input above. All-time
progress toward `targetAmount` is a separate concern — see § Savings goal progress.

`savings-contributions` carries per-destination `transactions`
(`{id, date, type, amountBRL, note?}`, built in investment-tracker's
`monthlySavingsContributions`). The field is optional: a copy synced before it existed
yields `transactions: null`, the badge shows no count, and the modal says the detail
arrives with the next sync.

**Foreign-currency transfers are re-priced from this app's log.** Investment records
that the dollars landed in Wise, not the reais that bought it, so its `amountBRL` for a
USD/EUR/… transaction is an estimate at the BRL rate it knew that day (a little off what the
transfer really cost). Those transactions also carry `currency` +
`nativeAmount`, and `walletMonthFlow(synced, ids, log)` swaps the estimate for the
`amount` of a logged movement in the same month row with the same type and native amount
(±1 minor unit, each movement used once). Unmatched ones keep the estimate and are
flagged `brlFromLog: false`, which the modal shows in amber. Goal progress
(`walletMonthlyNet`) goes through the same function, so the card and the cell agree.
The year summary's "Investido de fato" and "Onde o dinheiro foi parar" still read the
month totals, which means estimates.

**Matching is by `walletId`, not by wallet name** — investment-tracker's `Wallet.id` is
stable even if the wallet gets renamed later; only the display name would go stale,
never the link itself. If `investmentSavingsStore.wallets` doesn't yet contain the id
a goal is linked to (e.g. sync hasn't happened yet in a fresh browser profile), the UI
falls back to showing the raw id rather than crashing.

## Savings wallets vs. goals

Two separate things on `/savings`, and conflating them was a real modelling mistake
worth not repeating:

- **A savings wallet** (`SavingGoal` — historical name, see the type's doc) is a place
  money goes month by month: one column of the grid, planned and logged per month, and
  optionally **connected to Investment-app wallets** so what actually landed there is
  read back instead of re-typed. Created with "Nova carteira"; edited by clicking its
  column header, which is also where the Investment connection is set.
- **A goal** (`SavingsTarget`) is an amount you want to reach — "R$50k" — funded by one
  or more wallets. Created with "Nova meta". **Only goals appear in "Progresso das
  metas"**; a wallet with no goal counting it is just a bucket in the grid, which is
  the point of keeping them separate (v1/v2 put the target on the wallet, which meant
  every bucket pretended to be a goal and the progress section listed empty cards).

`savingsStore` v3 migrates the old shape: each wallet that carried a `targetAmount`
becomes a standalone `SavingsTarget` funded by that one wallet, so anything already set
up keeps working. Deleting a wallet detaches it from every goal (the goal survives);
deleting a goal leaves its wallets and all their history alone.

## Savings goal progress (`/savings` → "Progresso das metas")

Answers "I want R$50k — how far in am I, and when do I get there?" for one
`SavingsTarget`. `goalProgressSelectors.ts` computes it; `GoalProgressCard` is the
summary and `GoalDetailModal` the drill-down (opened by clicking a card).

**Each member wallet is read from exactly one source, never both**, so nothing is
double-counted: a wallet connected to Investment-app wallets takes its figures from the
sync (the authoritative record of what actually landed), and an unconnected one falls
back to its hand-kept movement log in the grid — or, with no log, the ✓-toggled amount.
`goalWalletTotals` reports which source each wallet used (`fromInvestment`), and the
detail modal labels the rows "Investimentos" vs "manual" so a number is never
unattributable.

**Progress is all-time and target-scoped, deliberately independent of the year
selector above it** — a 50k goal doesn't restart every January, unlike the planning
grid on the same page. The card still shows the selected year's plan/realizado
(summed across the goal's wallets) on one line so the two readings sit side by side.

**What counts as progress:** net contributions into the goal's wallets (deposits minus
withdrawals). Note
this is *not* those wallets' market value — the sync payload carries contributions
only, never balances (see `SyncedMonthSavings`). That's the right basis on two counts:
it measures what the user actually controls, and it keeps the ETA stable, since a
market dip shouldn't push a savings deadline out by a year. Market value stays the
Investment app's job. If balances are ever wanted here, they'd have to be added to
`savings-contributions` on the investment-tracker side first — it's a protocol change,
not a finance-tracker one.

**Pace and ETA:** `monthlyPace` averages the last `PACE_WINDOW_MONTHS` (6) **calendar**
months ending at the current month, not "the months that had a contribution" —
skipping a month is part of the real pace, and averaging only active months would
promise a date nobody is on track for. `monthsToTarget = ceil(remaining / pace)`, and
is `null` (no ETA shown, by design) whenever there's no target, nothing left, or the
pace is zero or negative. A stale sync therefore reads as "sem aportes recentes",
which is honest — nothing has been *recorded* lately.

The card has a state for each of those cases (no wallets linked / no target set /
target reached / stalled / on track), because a card that silently shows nothing is
indistinguishable from a broken one. `GoalDetailModal` charts cumulative contributions
as an area with the target as a dashed `ReferenceLine`, then extends a dashed
projection at the current pace that lands exactly on that line at the ETA. Projections
longer than `MAX_PROJECTED_MONTHS` (60) are dropped entirely rather than truncated — a
dashed line stopping in mid-air short of the target reads as a bug, and the ETA is
stated in words above the chart anyway.

Math is unit-tested in `goalProgressSelectors.test.ts` (window boundaries, year
rollover, multi-wallet aggregation, withdrawals netting out, every no-ETA case).

## Savings wallets in another currency

A savings wallet can be held in USD/EUR/GBP (`SavingGoal.currency`; undefined = BRL).
The case it exists for: R$5.200 sent to Wise became US$1.000. The wallet holds dollars,
so its worth in reais should move with the exchange rate instead of being stuck at
5.200 forever.

**Two different numbers, both kept, neither derived from the other:**

- `SavingMovement.amount` is always **BRL, frozen** — the reais that genuinely left the
  account that day. This is what the month's budget has to answer for, so `monthResto`,
  the CSV report, the hub summary card and the year totals keep reading it and stay
  correct. Revaluing it would retroactively rewrite what a past month cost.
- `SavingMovement.nativeAmount` (+ `rate`, the rate of that transfer) is what the wallet
  actually **holds**. Goal progress multiplies the native balance by **today's** rate, so
  a goal card reads R$6.000 when the dollar is at 6,00 and R$4.500 when it's at 4,50.

`walletMonthlyNet` (`goalProgressSelectors.ts`) revalues **every month** of a foreign
wallet, not just the total — otherwise the evolution chart's final cumulative point
wouldn't equal the headline balance it sits under. Rate resolution degrades in steps,
never to a guess: live quote → the most recent rate the user actually transacted at
(offline) → the historical BRL amounts, i.e. exactly today's behaviour. An
Investment-connected wallet is **not** revalued here: that app already converts each
transaction at its own historical rate and owns that math.

`plannedAmount` stays BRL for a foreign wallet too — you plan how many reais to send,
because the salary funding it is in reais, and the grid's "Sobra" column depends on it.

Rates come from `utils/fxRates.ts` (free keyless endpoint, quoted per-USD and converted
to reais-per-unit), cached in `localStorage['finance-fx-rate-cache']` for 6h and shared
through `hooks/useFxRates.ts`, which reads the cache synchronously so the first render
already converts. `SavingMovementsModal` shows both amount fields for a foreign wallet, and the rate it
stores is the one implied by what was actually typed, not the quote.

**The two amounts are independent facts, not two views of one number** — USD is what
landed in the wallet, BRL is what left the account, and the rate between them is
whatever the bank really charged. So the quote only ever *suggests* the BRL side, and
correcting it moves the implied rate rather than the dollars; it used to recompute the
USD figure, which silently rewrote how much you had bought when you fixed what you
paid. The two rules are pure and unit-tested in `utils/fxRates.ts`
(`fxRates.test.ts`): `suggestedBRL()` declines to overwrite a BRL figure the user
corrected (unless they cleared it back to zero, where re-suggesting is a help), and
`isBRLCorrection()` ignores a value identical to the quote, so focusing the field and
tabbing straight out doesn't pin it. `AmountInput` takes a `currency` prop for the same
reason the fields are separate — the USD field used to render "R$ 98,00".

## Savings movements — logging money in *and* back out (`SavingMovementsModal`)

A `MonthlySaving` used to hold one editable number per (goal, month), so taking money
back out had nowhere to go: the only way to reflect a resgate was to edit the saved
amount down, which left no record that it ever happened. `MonthlySaving.movements` is
the itemized log — each `SavingMovement` is a dated `deposit` or `withdrawal` with an
optional reason, amount always >= 0 with the direction in `type` (same convention as
investment-tracker's `Transaction`).

**`actualAmount` stays the derived net of that log** (`netOfMovements`, exported from
`savingsStore`), maintained by `addSavingMovement`/`deleteSavingMovement`. That is
deliberately the same arrangement as `MonthConfig.actualSalary` ← `SalaryReceipt[]`,
and for the same reason: `actualAmount` is read by `monthResto`, the hub summary card,
Insights' savings chart, the CSV report and `SavingsProgress` — making the log the
source of truth *behind* that field means all of them keep working untouched and a
withdrawal correctly lowers Resto without a single one of them knowing movements
exist. A month can legitimately go negative (more out than in) and `isPaid` still
means "something real was recorded", so `savingsRealizedOrPlanned` picks the actual
over the plan.

**There is no manual "✓ saved" toggle any more** (`toggleSavingPaid` was removed). It
let a month stay green after the money was taken back out. The grid input is the
**plan only**; what was really saved comes from exactly one source per cell
(`monthActual()` in `Savings.tsx`): the Investment sync for a connected wallet when it
has anything that month, otherwise this log. **Each cell is a load bar** (`SAVING_TONE`
in `Savings.tsx`): the plan input sits on a track whose fill is how much of it really
happened — `savingCellStatus(planned, realized, monthIsOver)` picks the colour and
`savingFillPct()` the level (`selectors/savingStatusSelectors.ts`, unit-tested). Dashed
empty track = planned, month not over; amber partial fill = parte (shows `NN%`); soft
green full = realizado (`NN%` only when above plan); soft red full = não realizado
("nada guardado") or saiu mais do que entrou. Fills are deliberately faint (~15–20%
alpha) so the numbers stay readable; a 2px bottom edge in the solid colour carries the
level. The result line under the input opens the log. "Poupança realizada" and each
goal card's year figure sum the same per-cell reading, so they include synced months.
The grid's **Realizado** column (formerly "Investido real") is the same sum per month
across every wallet, hidden ones included, so it always equals the cells to its right.
It used to show the Investment app's month total, which was wrong three ways: it counted
deposits only by default, included Investment wallets that no savings wallet points at,
and priced foreign transfers at that app's estimate instead of the reais paid. That
month total is still what the "Investido de fato" card (with its Depósitos/Líquido
toggle) and "Para onde foi" show.

`savingsStore` v4 (`dropManualConfirmations`, also applied by `applyImport` so an old
backup can't bring ticks back) resolved existing ticks once: on a **connected** wallet
the tick is dropped (the sync is the record, plan kept); on an **unconnected** one it
becomes a logged deposit "Registrado antes do histórico", since nothing else records
it. `addSavingMovement` still folds a stray ticked `actualAmount` into such a deposit
for the same reason. `setSaving` only edits the plan. Deleting the last movement
reverts the row to plan-only (`actualAmount` undefined, `isPaid` false).

**Savings period (`savingsStore.statsStart`, 'YYYY-MM' or null):** every statistic on
Poupança ignores months before it — the summary cards, "Para onde foi", goal progress
(`goalProgress`/`goalWalletTotals` take a trailing `since` arg; a period starting inside
the 6-month pace window shortens the window instead of counting earlier months as zero),
the grid's Realizado total and the per-wallet footer. Earlier months stay in
the grid, dimmed, under a dashed violet divider ("Período atual · estatísticas desde
…", × removes it); the flag icon on a month label's hover moves the start there.
Exists because the user's wedding (to Apr 2026) was paid from savings made before any
tracking, and those withdrawals swamped every total — v5 starts existing data at
`'2026-05'`; a fresh profile starts at null. Not part of the JSON backup.

**Per-wallet footer total** (`getGoalYearStats().expected` in `Savings.tsx`): each month
counts its real result (sync or log, same `monthActual()` as the cell) once anything is
recorded **or** the month is over — a past month with nothing recorded counts 0, not its
plan — and its plan only while it's still ahead and untouched. It used to sum the plan
alone, which kept counting money that was never saved. The plan-only sum is in the tooltip.

**Hiding a wallet per year:** `SavingGoal.hiddenYears` (`setGoalHiddenInYear`) — the
eye-off icon in a column header hides that wallet from that year's grid ("no plans for
the car this year"); hidden ones show as chips above the grid, click to bring back.
View only: hidden wallets' rows still count in every total.

In the grid each cell shows `⇅N R$ X` when a log exists (red when the month nets
negative) and a hover-only `+ registrar` when it doesn't — 12 months × N goals of
always-visible buttons would drown the table. The year summary adds a "já descontado
R$ X resgatado" line whenever the year has withdrawals, because `totalYearActual`
already nets them off and a number that quietly went down is exactly the problem this
feature exists to fix. Tests: `src/store/savingMovements.store.test.ts`.

---

## Tests

```bash
npm test          # TZ=America/Sao_Paulo vitest run
npm run typecheck # tsc -b --noEmit
npm run lint && npm run build
```
- `vitest.config.ts` defaults to the **node** environment. A test that needs
  `window`/`localStorage` (stores, migrations, orbitHub, render tests) starts with a
  `// @vitest-environment jsdom` docblock. Store tests are named `*.store.test.ts` and
  reset with `useX.setState(useX.getInitialState(), true)` + `localStorage.clear()`.
- Dates: `vi.useFakeTimers()` + `vi.setSystemTime()`; the fixed TZ makes UTC-vs-local
  bugs reproducible.
- Covered: every `src/selectors/*` file (month/insight/tax/hub summary/recurring/
  quick-expense/category usage/goal progress/debt), `formatters`, `dateUtils`, `fxRates`,
  `exportImport` +
  `store/backup` (round trip, old format, invalid files), `salarySync`, `orbitHub`,
  `financialStore` + `templateStore`, delete cascades + persist versions,
  `downloadBlob`, tax prediction refresh/staleness, duplicate-id repair + picker render test (boot + restore), `ConfirmDialog` (a11y + Escape), five
  `src/migrations/*` fixtures, and a
  Dashboard render test (no store writes during render).
- Test files are inside `src/`, so they're typechecked by `tsc -b` — import vitest
  globals explicitly.
