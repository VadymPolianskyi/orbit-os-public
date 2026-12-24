# Investment Tracker — Portfolio & Transactions SPA

## Quick start
```bash
PORT=5177 npm run dev   # → http://localhost:5177
npm run build           # tsc -b && vite build
npm test                # vitest (TZ=America/Sao_Paulo); jsdom per-file via `// @vitest-environment jsdom`
npm run typecheck       # tsc -b --noEmit
```

FX: `fetchFxRateToUSD` (`src/utils/fxRates.ts`) persists dated rates in
`localStorage['investment-fx-rate-cache']` forever, but today/future dates
(`@latest`) only in memory with a 10-minute TTL — stale `:latest` keys from older
builds are purged on read. `NumberInput` parses via `parseDecimal`
(`src/utils/formatters.ts`), which accepts both `1.234,56` and `1,234.56`; a lone
`,` or `.` is always the decimal.

This app is one piece of a larger suite — see
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map, port list,
and cross-app `postMessage` protocol before touching anything that talks to `hub`,
`finance-tracker`, or `fitness-tracker`.

## Stack
Vite + React 19 + TypeScript + Tailwind CSS v3 + Zustand v5 + Recharts v3 + date-fns +
React Router v7 + lucide-react. No backend — localStorage via Zustand `persist`.
Currency: USD is the internal unit of account (see data model below); no centavos-style
integer scaling anywhere in this app, unlike finance-tracker's BRL centavos.

---

## Pages

| Route | Page | What it does |
|---|---|---|
| `/` | Dashboard (`src/pages/Dashboard.tsx`) | KPI row (total/stable/investment/rate or debt), allocation pie, value-over-time, stacked composition timeline, dominance chart, monthly capital deployed, interest/dividends, top holdings, gain/loss by class |
| `/log` | Transaction Log (`TransactionLog.tsx`) | Full transaction table with class/wallet/asset/type filters, sortable columns, inline edit/delete; month sub-headers when sorted by date, colored Class/Wallet badges, a Note column — see below |
| `/crypto` | Asset class page (`AssetClassPage.tsx`, `assetClass="Crypto"`) | Live CoinGecko prices, net-capital-invested banner, per-broker comparison view when >1 wallet holds this class, stablecoins split into their own table section, P&L-per-coin chart |
| `/stocks` | Asset class page (`assetClass="Stock"`) | Same `AssetClassPage` shell, no live price feed (manual `currentPrice`) |
| `/cash` | Asset class page (`assetClass="Cash"`) | Same shell; cash "holdings" valued at latest FX rate, not cost-basis math |
| `/metals` | Asset class page (`assetClass="Metals"`) | Same shell |
| `/land` | Asset class page (`assetClass="Land"`) | Adds a purchase-progress bar (fraction of the fixed land price, `LAND_TOTAL_BRL`, paid) and an "Add payment" modal that fetches a live USD→BRL rate and books a R$500 Deposit |
| `/ua` | Asset class page (`assetClass="UA"`) | Same shell — Ukrainian govt bonds |
| `/debt` | Asset class page (`assetClass="Debt"`) | Same shell; holdings table is generally empty here — see `debtByCounterparty` selector instead, surfaced on the Dashboard KPI card |
| `/asset/:assetId` | Asset Detail (`AssetDetailPage.tsx`) | Single-asset view: description, held/avg-cost/price/value stats, unrealized-or-realized P&L, per-wallet quantity breakdown, transaction-price-history chart, full transaction list for that asset |
| `/dividends` | Passive income (`DividendsPage.tsx`) | Dividends, interest **and** staking rewards: KPIs, monthly trend, by type / year / wallet, month × year grid, top sources, every payment — see § Passive income page |
| `/income` | Income (`IncomePage.tsx`) | Manual monthly income log (USD) + investment-rate chart (`invested / income` per month) + "Sync income" button opening `IncomeSyncModal` |
| `/plan` | Plan (`PlanPage.tsx`) | Projects a wallet forward (monthly deposit, rate, years, goal → three scenarios); inputs published by each wallet's return card — see § Wallet return & plan |
| `/settings` | Wallets & Assets (`WalletsAssets.tsx`) | CRUD for wallets, the caixinhas inside them (add / rename / delete, nested under the wallet) and asset definitions, plus the Backup card (full JSON export/import — see § Backup) |

All routes render inside `Layout.tsx` (fixed `Sidebar` + `<Outlet/>`), mounted once in
`App.tsx` alongside always-on `ParentBridge`, `RouteBridge`, and `SalaryReceiptListener`.

---

## Key data model (`src/types/index.ts`)

```typescript
AssetClass       'Crypto' | 'Stock' | 'Cash' | 'Metals' | 'Land' | 'UA' | 'Debt'
                 // seeded from the source Invest.xlsx "Settings" sheet's own vocabulary

TransactionType  'Deposit' | 'Withdraw' | 'Buy' | 'Sell' | 'Interest' | 'Comission'
                 // ('Comission' spelling matches the source spreadsheet, kept for
                 // re-import consistency) | 'Rebalance-In' | 'Rebalance-Out'

Currency         'USD' | 'BRL' | 'EUR' | 'CHF' | 'UAH'

Wallet           id/name/caixinhas?: {id,name}[]  // caixinhas = labelled pots INSIDE the wallet, see § Caixinhas
                 // (`parentId` is a deprecated leftover of the old caixinha-as-wallet model — nothing writes it)

AssetDef         id/symbol/assetClass/currentPrice?/description?
                 // currentPrice is manually maintained, always USD, one value per
                 // asset (not per wallet); description is free text shown on detail page

Transaction      id/date (ISO yyyy-mm-dd)/transactionType/assetClass (denormalized from
                 the asset, for fast per-class filtering)/walletId/assetId
                 /amount   — quantity, always >= 0; direction comes from transactionType
                 /rate     — price PER UNIT, ALWAYS in USD, converted at entry time if
                             priced in a foreign currency. amount and rate are plain
                             floats, NOT centavos — no integer scaling anywhere here.
                 /currency — the currency the price was ORIGINALLY quoted in; provenance
                             only, never used in math (all math already assumes rate is USD)
                 /caixinhaId? — which caixinha of `walletId` the money sits in; unset = the wallet's main balance
                 /note?

Snapshot         id/date/assetClass/totalValueUSD
                 // one row per Snapshot sheet entry — a timestamped total value per
                 // asset class, feeds the value-over-time / stacked-timeline charts
```

`amount * rate` is the USD value of a transaction everywhere in the codebase
(`transactionValue()` in `src/selectors/transactionSelectors.ts`); there's no separate
"amount in original currency" field — `currency` is metadata only.

---

## Zustand stores (`src/store/`)

| localStorage key | File | Owns |
|---|---|---|
| `investment-transactions` | `transactionStore.ts` | `Transaction[]` — add/update/delete/`importTransactions` (bulk) |
| `investment-assets` | `assetStore.ts` | `AssetDef[]` — add/update/delete |
| `investment-wallets` | `walletStore.ts` | `Wallet[]` — add/update/delete/hide, plus `addCaixinha` / `renameCaixinha` / `removeCaixinha` (see § Caixinhas). `transactionStore.clearCaixinha` is the matching transaction-side action |
| `investment-income` | `incomeStore.ts` | `IncomeRecord[]` (id/month `YYYY-MM`/amountUSD/note) — manual income log feeding the Income page's investment-rate chart |
| `investment-snapshots` | `snapshotStore.ts` | `Snapshot[]` — `importSnapshots` (bulk, appends) + `recordDailySnapshot(date, totalsByClass)`, which the Dashboard calls on every visit to write today's mark (see § Snapshots are recorded daily). No add/update/delete UI |
| `investment-staking` | `stakingStore.ts` | `StakingPosition[]` — `upsertPosition`/`removePosition`/`importPositions` (one position per asset) |
| `investment-sync-settings` | `syncSettingsStore.ts` | Legacy: `salarySyncTarget` (unused) + `pendingSalaryReceipts` (emptied on mount) from the old wallet-based salary sync. Shape kept for backup compatibility — see below |
| `investment-wallet-plan-inputs` | `walletPlanStore.ts` | Per wallet (+caixinha) scope, per currency: live value, usual monthly deposit, XIRR/TWR, scenario spread — published by `WalletReturnCard`, read by `/plan`. Derived, not backed up |
| `investment-live-valuation` | `liveValuationStore.ts` | Last Dashboard-computed live total, read by `ParentBridge` via `hubValuation()` (`src/selectors/hubSummarySelectors.ts`). Persisted so a hub reload shows the last live figure instead of the cost-based estimate (which values unpriced crypto at avg buy price — ~9× off after a drawdown); flagged `valuation: 'last-live'` after 30 min. Dashboard only publishes after a real CoinGecko response (`hasFetchedPrice`), never the pre-price estimate. Not backed up (derived) |
| n/a | `backup.ts` | `snapshotStores()` / `applyImport()` — glue between the stores and `utils/exportImport.ts`, see § Backup |
| n/a | `nanoid.ts` | Local ID generator: `` `${Date.now()}-${random}-${counter++}` ``, shared by every store's `add*` action — not the real `nanoid` package |

Every persisted store has an explicit `version` (all `1`). The six that had none
(transactions/assets/wallets/income/snapshots/staking) got `version: 1` with an
identity `migrate` — v1 is the same shape as the old unversioned (v0) blobs, which
several `src/migrations/*` scripts still write with a literal `version: 0` when a key
doesn't exist yet; that's fine, persist just runs the identity migrate on rehydrate.
Bump the version and transform in `migrate` on any future shape change.

**Salary receipts are income, not deposits.** A `salary-receipt` from Finance (root
CLAUDE.md §4) is recorded by `SalaryReceiptListener` as an `IncomeRecord` for its month
— `{month, amountUSD, note: "Salary from Finance (salary-receipt:<id>)"}` — with nothing
to choose. Pure rules in `src/components/income/salaryReceiptQueue.ts`
(`decideReceipt`): skip a non-positive amount; skip a receipt already recorded (note
marker); **skip a month that already has income logged another way**
(`monthLoggedElsewhere` — the Income page's "Sync income" or a hand-typed entry), so a
manually synced salary is never doubled. Receipt-created records don't block each
other, so several partial receipts in one month add up. A skipped receipt raises a
dismissible notice with **Add anyway**, so the call stays the user's.

This replaced a design that booked each receipt as a `Deposit` into a Cash wallet picked
in a one-time `SalarySyncSetupModal`. It was reported as wrong on two counts: salary
isn't tied to any wallet or currency, and the modal **could not be dismissed** — Cancel
only hid it until the next page load, because the receipt stayed in
`pendingSalaryReceipts`. On mount the listener now runs that legacy queue through
`resolveLegacyQueue` (record or skip, same rules), **empties it**, and posts
`orbit:attention` `pending: 0` to clear the hub badge. `syncSettingsStore` keeps its
persisted shape (`salarySyncTarget`, `pendingSalaryReceipts`) only so backups written
by older builds still validate and import; nothing reads `salarySyncTarget` any more.

---

## Advisor (`/advisor`)

- `selectors/advisorSelectors.ts` (pure, tested): concentration, balance, losers, contribution pace,
  income. Rules describe the portfolio; they never say buy or sell. `investFacts()` is what the AI
  gets: weights and results, no wallets.
- `utils/marketMood.ts`: fear & greed, no AI. Crypto is the alternative.me index. **Stocks are
  Orbit's own estimate** (S&P 500 against its 125-day average, and the VIX, ranked over a year),
  because CNN's index has no free feed; the page says so. Cached for an hour.
- `hooks/usePricedHoldings.ts` is shared with the Dashboard, so both show the same prices.

## Backup (export / import)

Settings page (`/settings`) → "Backup" card (`src/components/settings/BackupSection.tsx`).

- **Format** — `src/utils/exportImport.ts`: `EXPORT_VERSION` (1), `buildExportPayload()`
  → `{app: 'investment-tracker', exportedAt, version, transactions, assets, wallets,
  income, snapshots, staking, syncSettings: {salarySyncTarget, pendingSalaryReceipts}}`.
  `exportToJSON()` downloads `investment-tracker-backup-YYYY-MM-DD.json` (anchor appended
  to body, `revokeObjectURL` deferred). `readImportFile()` reads + JSON-parses.
- **Excluded on purpose** — FX rate cache (`investment-fx-rate-cache`), live price hook
  state, `liveValuationStore`, `orbit-theme`, and the one-off migration guard flags
  (a restored backup is already post-migration data; migrations stay no-ops only
  because the flags in *this* browser are set — on a fresh browser they'd run on boot
  before you import, and the import then overwrites whatever they produced).
- **Validation** — `validateImport(unknown)` → `{ok:true,data}|{ok:false,error}`.
  `transactions`/`assets`/`wallets` are required; items are shape-checked (ids,
  enums for `transactionType`/`assetClass`/`currency`, finite numbers). Optional
  sections (`income`/`snapshots`/`staking`/`syncSettings`) are checked when present,
  and a **missing optional section means "leave that store alone"** — it isn't in
  `data`, so `applyImport` skips it. Rejects another app's backup (`app` mismatch) and
  `version > EXPORT_VERSION`.
- **Apply** — `src/store/backup.ts`: `snapshotStores()` builds the sections;
  `applyImport()` **replaces** via plain `setState` (the stores' own `import*` actions
  append). The UI validates first, then shows an inline confirmation with counts from
  the file (`describeImport()` → `{replaced, kept}`), and only overwrites on confirm.
  Success/error are shown inline, no `alert()`.
- Tests: `src/utils/exportImport.test.ts`, `src/store/backup.test.ts`.

---

### Automatic on-disk backups

The manual export above only helps if someone remembers to press it, and everything else lives in
the browser's localStorage — which a profile reset, "clear site data" or a corrupt store takes
whole. So the dev server keeps timestamped copies **outside the browser**, in
`investment-tracker/backups/` (gitignored — personal financial data; `BACKUP_DIR` overrides it).

- **Server** — `vite-backup/plugin.ts` (a Vite plugin, registered in `vite.config.ts`) serves
  `GET /__backup` (list), `GET /__backup/<name>` and `POST /__backup?kind=auto|manual|pre-restore[&force=1]`.
  Same-origin only (a cross-origin request gets 403); file names are matched against a strict pattern, so
  nothing else on disk can be named. The handler itself is `createBackupMiddleware(dir)`, which the plugin mounts and
  which production runs in `deploy/backup-server` (files in `/opt/orbit/data/backups/investment` on the
  orbitos.live server, behind the login gate). Logic is in `vite-backup/backupFiles.ts` (tests next to it). It
  imports `node:fs`, so it must never be imported from `src/` — `src/utils/backupClient.ts` restates the
  types for that reason.
- **File names carry the metadata**: `auto-20261013T134800Z-2823tx-9c44c9cd.json` = kind, UTC time,
  transaction count, 8 hex of a content hash (computed without `exportedAt`). Listing, dedupe and the
  guard below never open a file. The payload is the same export format as the manual backup, so a
  file restores through `validateImport` → `applyImport`.
- **Client** — `components/shared/AutoBackup.tsx` (mounted in `App.tsx`, so it also runs in the hub's
  background iframe): one copy ~20 s after load (after the boot migrations), then only when a store changed
  *and* ≥ 10 min passed, plus when the tab is hidden. The server skips a copy identical to the newest, so an
  idle app writes nothing. Status lives in the non-persisted `autoBackupStatusStore`; failures go to
  `console.warn` (`[Backup]`, forwarded to the dev log) and to Settings.
- **Retention** (`namesToPrune`): newest 48 auto, then one per day for 90 days; 20 manual; 10 pre-restore.
- **Data-loss guard** — an automatic backup is refused (409 `shrunk`) when it has ≥ 10 fewer
  transactions than the newest backup. That is the profile-reset signature: the boot migrations re-seed the
  history from `src/data/imported*.json`, which brings back ~96% of the rows but none entered since — too
  close to the real count for a *ratio* to catch (a 90%-ratio version let exactly this through in testing).
  Automatic backups then pause, and `BackupGuardBanner` (Layout) offers "Open backups" / "Back up anyway".
  Manual backups and the pre-restore copy are never guarded; a restore clears the pause.
  **A synced browser is never guarded** (`guardApplies` in `utils/autoBackupRunner.ts`): when it shows exactly the
  server's shared document, the backup is a copy of that document. On 2026-12-16 a restore on the sync server left
  orbitos.live's backups paused for good, because the newest file was the broken 2987-transaction state. Offline or
  with unsaved changes, the guard still applies. Settings → Backup can also delete a backup (`DELETE /__backup/<name>`).
- **The full history rebuild runs once for the shared history**, not once per browser: `fullRebuildAlreadyDone`
  (`utils/runRebuild.ts`) counts it done when current rebuilt rows cover half the window (`sharedHistoryRebuilt`).
- **Restore** — Settings → Backup lists the backups; Restore goes through the same validate → confirm →
  overwrite flow as a file import, and first saves a `pre-restore` copy of what it replaces.
- **Limits**: only works while the dev server runs (it always does here — `run-all.sh` / `.claude/launch.json`);
  with no server the Settings card says so. Two browsers on the same server (e.g. a preview browser with a fresh
  profile) write into the same folder — the guard is what keeps the fresh one from becoming "newest".
  The backup folder is not itself backed up; point `BACKUP_DIR` at a synced folder (iCloud/Dropbox) if you want that.

## Transaction form: asset picker

The Asset select (and a Dividend's "Paid by") is built by `assetPickerSections()` (`components/transactions/assetPicker.ts`,
tested in `assetPickerSections.test.ts`) as ordered optgroups:

1. **In {wallet} now · {category}**: assets with a non-zero balance in this wallet (|qty| > 1e-8, so a sold-out
   position's float crumb counts as closed). They are grouped by `pickerCategory`: instrument type for Stock/UA (FIIs
   first, then Stocks, ETFs, Funds, Bonds), coin category for Crypto, and Cash last.
2. **Held in {wallet} before**: closed positions. A late dividend can still come from one.
3. **Not used yet / Not used in this wallet**: never-booked assets, plus other classes' currency assets.
4. **Other assets**: used only in other wallets. These are pickable, which is how you book the first ETH on Binance
   when ETH had only been in Trust; they used to be hidden. "Paid by" leaves this group out.

The form's default option is the first of these, so a new Buy starts on something held now, not on whatever asset was
created first. A fiat-only wallet (explicit `defaultCurrency`) still never offers Crypto. A Dividend's "Received as"
stays limited to the wallet's currency assets. `assetPickerGroups()` (wallet vs. other) is what the sections are
built on.

## Transaction form: currency and rate follow the wallet

Reported: in XP (a B3 broker, reais only), Mercado Pago and NuBank, every Deposit, Buy or Dividend opened as
"Priced in: USD" with a required "Rate (USD)" field, so the currency was re-picked every time. The pure rules are in
`components/transactions/formCurrency.ts` (tested in `formCurrency.test.ts`):

- **Wallet currency** (`walletCurrency`): an explicit `Wallet.defaultCurrency` wins. Otherwise it is the fiat cash
  asset (BRL/USD/EUR/CHF/UAH, never USDT) that most of the wallet's rows use, if it is a clear majority. That gives
  XP → BRL, IBKR → USD and Mercado Pago → BRL. **Don't infer from `Transaction.currency`**: the old form defaulted it to
  USD, so 554 of XP's 613 rows say "USD". A wallet with any Crypto row gets no currency. Only an explicit setting
  hides Crypto from the picker. Settings → wallet shows the inferred value ("Not set — BRL inferred from its history").
- **Defaults for a new transaction:**
  - Deposit/Withdraw/Interest start on the wallet's own cash asset. `walletCashAsset` picks the same-symbol asset
    this wallet actually uses, which for XP is the Stock-class BRL sweep.
  - `defaultPricingCurrency`: a fiat cash asset is priced in itself, a coin or stablecoin in USD, and anything else
    (AZZA3, an ETF) in the wallet currency, falling back to USD.
  - A Dividend asks for "Paid by", the amount and the date. The cash it lands in (`dividendCashAsset`: the wallet
    currency's cash asset in the payer's class) is shown as a line with a *change* link.
- **Display** (`pricingMode`):
  - `usd-locked` (USD or a stablecoin): $1, locked.
  - `self-fx` (BRL priced in BRL): "Amount (BRL)", with no rate field.
  - `price-fx` (AZZA3 in BRL): Quantity plus a "Price per unit" field with a small currency select.
  - `price-usd`: the price is the rate.
  - Non-USD modes show the total, its USD value and "1 USD = 5.49 BRL on dd/mm/yyyy" as information. *override*
    opens a "{currency} per USD" field. A failed lookup opens it on its own; this replaced the old required
    "Rate (USD)" fallback.
  - The override is stored as USD per unit, like `rate`. The auto-settle cash leg uses the same FX rate.
- **Editing:**
  - A self-priced row opens with its saved rate as the override ("rate saved with this transaction"), so saving
    without changes never re-prices history. Changing the date or the currency drops it.
  - A `price-fx` row back-fills its per-unit price from the saved rate ÷ the looked-up FX rate.
  - Legacy rows (BRL stored as priced in USD) keep the currency select, so they can be corrected or left alone.
- Unchanged: `rate` is always USD per unit and `currency` is provenance; also the auto-settle cash and commission legs,
  the stablecoin settle, the USD and stablecoin locks, `NumberInput` committing on every keystroke, and the caixinha
  and asset pickers.

## Transaction form: cash in hand

The wallet named **Cash** (`isCashInHandWallet`, `formCurrency.ts`) is money in hand, not a bank. A form opened on `/cash`
with no wallet tab picked starts on it and shows just **Currency** and **Amount**, with a "Book it to a bank or wallet
instead" link that brings back the Wallet select (where it reads "Cash (in hand)"). It has no inferred currency
(`walletCurrency` → undefined unless `defaultCurrency` is set): a BRL majority in its history used to label it
"Cash · BRL". A class-scoped form also drops the "(Cash)" suffix from currency options, since it only lists that class.

## Transaction Log search

`/log` has, besides the class/wallet/asset/type selects, a free-text search and a
from/to date range. `filterTransactions(txns, filters, searchText?)` takes
`query`/`dateFrom`/`dateTo` (inclusive `YYYY-MM-DD`) and an optional `searchText(t)`
callback — the page passes asset symbol + wallet name + type + currency + note — and
requires every query word (accent/case-insensitive). A "Clear filters" link and an
"N of M" count appear whenever any filter is active.

## Selectors (`src/selectors/`)

| File | Computes |
|---|---|
| `portfolioSelectors.ts` | The bulk of the app's math: `assetHoldings()` (per-asset quantity/avg-cost/current-value/P&L, with special-cased currency-like assets valued at latest FX rate instead of cost-basis), `holdingsForClass`, `allocationByClass`, `totalPortfolioValue`, `stableVsInvestment` (Cash+Metals vs. everything else), `valueOverTime`/`stackedValueOverTime` (from `Snapshot[]`), `withLiveToday`/
`withLiveTodayStacked` (append a live-estimate point for today when the recorded
series has gone stale — see below), `distributionWithinClass`, `distributionBySector` (same shape, grouped by sector/mandate instead of by asset — see below), `gainLossByClass` (unrealised + realised P&L per class), `topHoldings`, `closedPositions` (fully bought-and-sold round-trips that don't show up in `assetHoldings` at all), `cryptoCapitalFlow`/`cryptoAvgCost` (Crypto-specific: Deposit=new money in; avg cost shares `costBasisAcquisitions` with `assetHoldings` — Buy, crypto Deposit and unpaired Rebalance-In at cost, Interest/Dividend/Staking Reward as zero-cost units that lower avg cost, running average reset when the position closes — see § Average cost is a running average; `gainLossByClass` likewise treats that income as profit, not invested capital), `debtByCounterparty` (Debt class grouped by wallet/counterparty, not by asset; netted per `walletId|currency`, each group converted at its own latest non-zero rate, then summed per wallet), `monthlyInvestedByClass`, `monthlyDividends` (by asset class), `monthlyDividendsByInstrument` (Dividend-type only, by instrument — see below) |
| `transactionSelectors.ts` | `filterTransactions`, `transactionValue` (`amount * rate`), `sortTransactions`, `sortByEntryDesc` (newest day first, newest *entry* first within a day — see below), `monthlyVolume` (Deposit/Withdraw USD per month — see below) |
| `priceFetchOrder.ts` | `heldFirstSymbols()` — the order to ask a price feed for symbols in: currently-held first (see § Live prices) |
| `interestSelectors.ts` | `interestByWallet()` / `monthlyInterest()` — accumulated interest and its month-by-month trend, per wallet (see § Interest earned) |
| `walletTabs.ts` | `isWalletFolded()` — which wallets `AssetClassPage`'s tab bar folds behind "Show N hidden wallets" (see below) |
| `assetDetailSelectors.ts` | `assetPriceTimeline()` — builds a price-over-time series from an asset's own transaction history (there's no market-price feed for arbitrary assets, so this plots what was actually paid/received), tagging each point `in`/`out`/`neutral` |

All selectors are pure functions over store data — never stored themselves, always
recomputed (typically `useMemo`'d) from the raw `transactions`/`assets`/`wallets`/
`snapshots` arrays.

### Monthly volume is cash movement only, not every debit/credit

`monthlyVolume()` used to bucket every `TransactionType` into inflow (INCREASES:
Deposit/Buy/Interest/Rebalance-In) or outflow (DECREASES: Withdraw/Sell/Comission/
Rebalance-Out) — the same split `assetHoldings`/quantity math uses. That reads wrong
on an `AssetClassPage` "Monthly volume" chart: a Sell just converts a holding to cash
*within* the same wallet (often followed immediately by a Buy of something else), so
every rebalance showed up as a wave of "outflow" that was never actually money leaving
the wallet. `monthlyVolume()` now counts **only** `Deposit` (inflow) and `Withdraw`
(outflow) — real cash crossing the wallet's boundary. `INCREASES`/`DECREASES` are
untouched and still used everywhere else (holdings, P&L, capital-flow math) — this is
a narrower, cash-movement-specific question that doesn't belong lumped in with them.

### "Recent transactions" is every type, not just Buy/Sell

Same family of bug as the volume chart above, same root cause: `ComparisonView`'s
"Recent trades" section (`AssetClassPage.tsx`) filtered to `Buy`/`Sell` only — fine
for Stock/Crypto, where trading really is the dominant activity, but wrong for Cash
(and Debt/Land/UA), where Deposit/Withdraw is what actually happens day to day. On a
wallet with no *recent* Buy/Sell at all, the section quietly fell back to showing
whatever old currency-exchange trade happened to be last — sometimes years stale —
while genuinely recent Deposit/Withdraw activity sat right there, excluded by the
filter. Fixed by matching the single-wallet view's existing convention: every type,
sorted by date. (`Comission` was excluded from both tables for a while as a
duplicate of the Buy/Sell row's own Commission column — see § Commission is a
separate ledger row for why it isn't any more.) The section is renamed
"Recent transactions" to match (it was never really just "trades" once Deposit/
Withdraw show up). Both tables also carry a **Note** column (`NoteCell`):
truncated to `max-w-[16rem]` with the full text on hover, since notes run from
one word to a sentence and the longest one would otherwise set the column width.
Auto-settle legs' generated notes ("Auto: funds buy of PRIO3") are shown too,
dimmed and italic, rather than filtered by prefix — a hand-written note on one
of those legs must not disappear because of a rule about how it starts. `transactionTypeBadgeClasses()` (module-level in
`AssetClassPage.tsx`) colors the Type badge for all 10 `TransactionType`s by
direction (green = in, red = out, violet = income) instead of the old Buy-only-green/
everything-else-red pair, and both this table and the single-wallet view's own
"Recent transactions" table now paginate via a shared `RECENT_PAGE_SIZE` (20) and a
per-view `recentCount` state with a "Show more" button, instead of a hard `.slice()`
cutoff with no way to see further back.

### A dividend row names the asset that paid it

A `Dividend` is stored on the cash it landed in, with the payer in `sourceAssetId`, so the Asset column read "BRL"
on every one. `transactionAsset()` (`selectors/transactionAsset.ts`, tested) puts the payer there, with "received in
BRL" under it; `TransactionAssetLabel` draws it in both recent-transactions tables and the Log, whose search also
matches the payer. A dividend with no payer keeps the cash and says "payer not set": edit the row to fill it in.

### Cost/unit and Total cost for every priced row

Both recent-transactions tables take these columns from `transactionCost()` (`selectors/transactionCost.ts`, tested).
It used to cover only Buy/Sell, so gold deposits, land instalments and staking rewards showed "—" even though
`amount × rate` is known exactly.

- **A Buy/Sell with an `Auto: funds` leg:** the leg's native amount, plus its commission. This is unchanged.
- **Land:** shown in reais, whatever `currency` the row was stored with. Cost/unit is `LAND_TOTAL_BRL` (the whole plot)
  with its USD value and the BRL/USD rate underneath. The rate is `LAND_TOTAL_BRL / rate`, which is exact from how
  `saveLandPayment` books an instalment. Total is `amount × LAND_TOTAL_BRL` with the USD value underneath.
- **Any other row with `rate > 0`:** USD per unit and USD total. That covers a gold deposit or withdrawal, a crypto
  transfer or reward, and an older trade with no cash leg, which used to show "—" when priced in BRL.
- **A cash asset's own rows (a BRL deposit) and unpriced rows:** still "—". A cash asset has no cost per unit.

### Closed positions start collapsed

`ClosedPositionsTable` (`AssetClassPage.tsx`) sits between the holdings and "Recent transactions". It is collapsed to
one row by default, "Closed positions · N" with the total realized P&L, so the recent transactions aren't a long scroll
away. The open/closed choice is kept in `localStorage['investment-closed-positions-open']` and shared by every class
page.

### Same-day ordering follows entry order, not array order

`Transaction.date` has no time component, so a plain `b.date.localeCompare(a.date)`
leaves everything booked on one day in whatever order the array already had.
The stores only ever append, so that is entry order — **oldest first** — inside
a list whose days run newest first. Deposit a balance, buy PRIO3, then buy
VILG11 in one sitting and the day read Deposit → PRIO3 → VILG11 under a heading
promising the opposite.

`sortByEntryDesc()` (`transactionSelectors.ts`) sorts by date descending and
breaks ties on the item's **index in the list handed in**, so callers must pass
a list still in store order (a filter of the store array, not something already
sorted). `sortTransactions`'s `date` field does the same, respecting `asc`/`desc`.
Both `AssetClassPage` "Recent transactions" tables, `AssetDetailPage`'s
transaction list, `DividendsPage`'s payment list, and the two "latest
transaction" lookups (`lastBuy`, `saveLandPayment`'s template row) go through it
— there are no raw date-only sorts left in `src/`.

There is no `createdAt` on `Transaction` to use instead. Adding one would need a
migration and still couldn't date the rows that already exist, whereas append
order already carries the answer for all of them. `groupLinkedTransactions` runs
*after* this and is unaffected: an auto-settle leg still renders directly under
the trade it belongs to.

### Emptied wallets fold into "Show N hidden wallets"

`AssetClassPage`'s wallet tab bar used to fold away only wallets explicitly
marked `hidden` in Wallets & Assets. A wallet that simply holds nothing in this
class any more still got a tab — so e.g. `/cash` showed a "NuBank (Emergency)"
tab reading `$0.00` next to the accounts that actually hold money. `isWalletFolded()`
(`src/selectors/walletTabs.ts`, pure + unit-tested) now folds a wallet when it's
explicitly hidden **or** `Math.abs(value) < EMPTY_WALLET_THRESHOLD` (0.01 — the
same threshold `assetHoldings` uses to drop closed positions, because after
dozens of buy/sell rows an emptied balance is a float crumb like `-3.6e-12`, not
a clean `0`).

Two consequences to keep in mind:

- **The selected wallet is never folded**, whatever its balance. You reach an
  emptied wallet through the very toggle that hides it, and its tab shouldn't
  vanish out from under the view it's driving — that's also how its own
  transaction history stays reachable. The "N hidden" count drops by one while
  it's selected, and it folds back the moment you switch to "All".
- The tab group renders at `walletTabs.length > 1` **or** one visible tab plus a
  non-zero `hiddenWalletCount`, so the selected-but-otherwise-folded wallet
  still gets its tab and the "All" button back out of it. With *every* wallet in
  a class emptied, only the "Show N hidden wallets" link renders, and
  `isComparisonView` (`selectedWalletId === null && walletTabs.length > 1`) goes
  false — "All" shows the aggregate single-wallet layout rather than a
  per-broker comparison of all-zero cards, which is the more useful reading.

### Interest earned, per wallet

Both `AssetClassPage` views carry an **Interest earned** card: accumulated
total, a month-by-month trend, and — once more than one wallet pays — a
per-wallet split. It renders only when something has actually been credited, so
a class or wallet that earns nothing gets no empty card. Scope follows the
wallet tabs: "All Stock wallets · 36 payments" narrows to "XP · 34 payments"
when you pick XP, because both selectors run over `scopedTransactions`.

- **The class pages pass `withDividends`** (both selectors), so the card also counts `Dividend` rows and
  is titled "Interest & dividends earned" when the scope has any. On Stock the same BRL sweep got old payouts
  logged as `Interest` and every newer one as `Dividend`; with dividends excluded the chart looked like
  payouts stopped in July 2026 while Aug–Oct had a dozen. The default (no flag) is still interest-only.
- **`INTEREST_TYPES` is `Interest` + `Staking Reward`, never `Dividend`.**
  Staking rewards are the crypto spelling of the same thing (which is why
  `convertCryptoInterestToStakingRewards` split them out of `Interest` in the
  first place), so `/crypto` gets a real staking-yield-per-wallet view out of
  the same card. Dividends are paid by a specific security, already have their
  own column and page, and folding them in here would make a savings account's
  yield indistinguishable from a stock payout.
- **`monthlyInterest()` fills empty months with zero**, between the first and last
  credit and — when `AssetClassPage` passes today as `until` — on to the current
  month. A month that paid nothing is a real gap and the line should show it. It
  used to stop at the last credit ("no data yet" ≠ "paid nothing"), but then a
  class whose last payout was in July looked like the chart was missing data
  through October; the axis now reaches the present and the cumulative line stays flat.
- `InterestTrendChart` stacks one bar per wallet in `walletColor` — the same
  hash-derived colour as the tabs and Log badges — with the running total as a
  line on **its own right-hand axis**. A cumulative figure outgrows a single
  month's credit within a year, so sharing one axis would flatten the bars to
  nothing. The selector keeps `byWallet` nested (a plain, testable shape) and
  the chart spreads it into the flat keys Recharts reads.

### Dividends column, and P&L with vs. without them

The holdings tables (both the single-wallet/whole-class one and
`ComparisonView`'s) carry a **Dividends** column and a two-line **P&L** cell:
price gain/loss on the first line, total return on the second when the asset
has paid anything.

```
ABCD11   10   $1.00   $1.05 LIVE   $10.50   20.0%   $3.00    +$0.50 (+5.0%)
                                                             +$3.50 (+35.0%) with div
```

Both lines are shown rather than one replacing the other, because they answer
different questions. The first is the mark-to-market on what is held right now.
The second adds dividends already banked — **including any paid on shares since
sold**, since `dividendTotalsByAsset` sums every `Dividend` row for that payer,
not just the ones covering the current position. That mixes a realised cash
figure with an unrealised mark, which is exactly what "total return" is, and
it's the number that matters for a FII bought for income: CPTS11 above is up
4.4% on price and 35.2% all-in. Percentages on both lines are over the same held
cost basis, so they're directly comparable. The second line is suppressed when
there is no price (no base P&L to add to) — the Dividends column still shows the
cash either way.

`dividendTotalsByAsset()` (`portfolioSelectors.ts`) keys on
`Transaction.sourceAssetId`, so it only sees structured `Dividend` rows; older
payouts logged as plain `Interest` with a free-text note name no payer and
aren't attributable (same limitation as `dividendsByAsset`, which this is the
Map-shaped sibling of). It takes transactions rather than assets so it can be
scoped to whatever the page is showing — one wallet or the whole class. A
Dividend row's own `assetClass` is that of the **cash it landed in** (a Stock
wallet's BRL sweep is a Stock-class asset), so those rows are already inside
`scopedTransactions` with no separate lookup. Instrument-group subtotal rows sum
the column too.

Crypto shows "—" throughout here by design: staking income is logged as
`Staking Reward`/`Interest`, which carry no `sourceAssetId`.

**Watch the colSpans** when touching these tables. The instrument-group subtotal
row's label cell used to be a literal `colSpan={4}` — one short of the row's real
width — so its subtotal rendered under "Current price" and its share under
"Value", a column left of where they belonged. (That predated the Dividends
column; adding one just gave the shift a third number to misplace.) Both tables
now derive it: `1 + Sector? + Wallet? + 3`, i.e. everything left of Value. The
Crypto "Stablecoins" separator still hard-codes a full-width span, and the
single view's total varies with `showCategories` (adds Sector) and
`selectedWalletId` (removes Wallet) — count the `<th>`s before changing either.
(`ComparisonView`'s recent-transactions table was also a `<th>` short of its
body — no header above the edit/delete column — which is the same drift one step
removed; it now has the empty header cell the single-wallet table always had.)

### Commission is a separate ledger row — the cash leg is NET, not gross

An auto-settled trade (`TransactionForm`'s "Also sell/buy {currency}" checkbox) is
up to three rows sharing one `linkGroupId`: the trade, an `Auto: funds` cash leg,
and an `Auto: commission` leg. **The cash leg carries the trade's own cost/proceeds
only — the fee is the separate `Comission` row.** `Comission` is in `DECREASES`
(`portfolioSelectors.ts`), so the two cash rows *together* move the balance by the
real gross amount: a R$100,00 buy with a R$2,00 fee books `Sell BRL 100.00` +
`Comission BRL 2.00` = R$102,00 out, which is correct.

**Don't "fix" this by making the cash leg gross.** That was reported as a bug ("it
should sell 102,00 to cover the commission") but the arithmetic was already right —
bumping the cash leg without also removing the commission leg's effect on the cash
asset double-counts every fee (every BRL fee is already netted in). What was actually wrong was the *display*: both
`AssetClassPage` recent-transaction tables filtered `Comission` rows out as
"clutter", so the `Auto: funds` row looked like the only cash movement and the trade
read as if the fee never left the wallet. Both tables now list `Comission` rows like
any other type, and `costBreakdown()` returns a `grossCash` field
(`cashLeg.amount ± commission`, `+` for a Buy, `−` for a Sell) that `TotalCostCell`
renders as a muted "R$ … cash out" line under the Total cost figure — the one
place the two legs are added back up into the figure a brokerage statement shows.

A one-off audit (no longer in the code) reconciled this for trades settled in
the **last 3 months** (older history is already reconciled against the source
spreadsheet by the import migrations, and re-linking decade-old rows on a
same-day/same-wallet heuristic is a worse bet than leaving them alone). It (a) adopts
a loose unlinked `Comission` row into the trade group it unambiguously belongs to —
same wallet, same cash asset, same date, and only when exactly one orphan and exactly
one candidate group contend, since two same-day trades in one wallet would otherwise
be a coin flip — and (b) realigns a commission leg whose wallet/asset/class/currency/
date/`rate` disagrees with its own cash leg, i.e. a fee deducted from the wrong
balance or converted at the wrong FX rate. Groups are assembled from the **full**
history and only then windowed by the cash leg's date, because a leg carrying the
wrong date is one of the things being repaired — filtering by date first would hide
exactly those rows from their own group. A trade whose fee row was never created at
all (the pre-fix `NumberInput` blur bug below) can't be repaired — the amount isn't
stored anywhere — so those are listed via `console.warn` for manual re-entry instead.

### Distribution donuts: wallet colours, percentages, clickable slices

`DistributionPieChart` (`src/components/dashboard/DistributionPieChart.tsx`) is
shared by three different breakdowns — by asset, by sector, and by wallet — so
the wallet-specific behaviour is injected rather than baked in:

- **`colorOf`** overrides the generic `PALETTE`. The wallet distribution passes
  `walletColor(slice.id)`, the same hash-derived colour the tab pills and the
  Transaction Log's wallet badges already use, so a wallet is one colour
  everywhere. The by-asset and by-sector charts pass nothing and keep the
  palette — nothing else on screen has an opinion about what colour "Energy"
  should be. Slices therefore carry an optional `id` (`DistributionSlice`);
  `AssetDistributionPoint` itself is unchanged.
- **`onSelect`** makes slices *and* legend entries clickable (with a pointer
  cursor); `ComparisonView` wires it to `setSelectedWalletId`, so clicking a
  wallet's slice on the "All" tab opens that wallet's tab.
- **Hover grows the slice** (`HOVER_GROWTH`, 8px) and **percentages are drawn
  on the band** — both unconditional, since they're useful on every breakdown.

Two Recharts v3 details worth knowing before editing this:

- Sectors are drawn by a custom `shape` (not the deprecated `activeShape`),
  which is what allows the hovered one to grow: Recharts sets `isActive` on
  whichever slice the pointer activated. A custom `shape` receives the `<Pie>`'s
  presentation props but only forwards what you explicitly hand to `<Sector>` —
  **`style` has to be passed through by hand**, or the `cursor: pointer` set on
  the Pie silently never reaches the slices.
- Percent labels are skipped below `MIN_LABEL_PERCENT` (5%): a thinner slice has
  no room for its own text without it spilling onto its neighbours, and those
  percentages are in the tooltip anyway. The text is white because it sits on
  the coloured slice, not on the page, so it needs no dark-mode handling.

### Sector chart and FII-vs-Stock dividend split

Both features reuse `classifyAsset()` (`src/utils/assetCategories.ts`) — the same
Stock/FII/ETF/Bond/Fund `instrument` + GICS-or-FII-mandate `sector` classifier the
holdings table already uses for its Sector column and instrument grouping.

- **"By sector"** (`AssetClassPage.tsx`, both the single-wallet view and
  `ComparisonView`) — a `DistributionPieChart` fed by `distributionBySector(holdings,
  sectorOf)`, gated behind `CATEGORISED_CLASSES` (Stock/UA) same as the existing
  instrument-grouped holdings table. `sectorOf` is the page's own
  `classifyAsset`-backed lookup, passed in rather than re-deriving from `assets`
  inside the selector, so the selector itself stays free of any direct dependency on
  the asset list.
- **"Stocks vs. FIIs"** (`DividendsPage.tsx`, next to the existing class-colored
  "Monthly income" chart) — `monthlyDividendsByInstrument()` groups **`Dividend`-type
  transactions only** (not Interest/Staking Reward, which have no specific paying
  security) by month and by the paying asset's (`sourceAssetId`) instrument type
  instead of its asset class. The existing `monthlyDividends()`/`DividendsChart`
  groups by asset class, which lumps every Stock-class payout — plain shares and FIIs
  alike — into one "Stock" color; this is what actually answers "am I a FII portfolio
  or a stock-dividend one". Colors come from a new `INSTRUMENT_COLORS` map in
  `assetCategories.ts`, alongside the existing `INSTRUMENT_LABELS`/`INSTRUMENT_ORDER`.

### Value & capital flow (one chart, two panels)

On every asset-class page "Trend over time" and "Monthly volume" are one card, `TrendVolumeChart`: the class value as an
area line on top, and under it — on the same numeric time axis, with identical y-axis width and margins so the plot
areas line up — the month's deposits (green, up) and withdrawals (red, down). Bars sit mid-month; only months inside the
trend's span are drawn; the period selector crops both. The line's tooltip also quotes that month's in/out. A single
selected wallet has no trend (snapshots are whole-class), so it keeps the plain `MonthlyVolumeChart`.

### A class's value line reads the snapshots against the transaction log

Snapshot rows exist only for classes worth something that day, and not every class was recorded every day. A rebuild
that couldn't price gold left Metals out from 05/10/2025, while the gold was held until 02/01/2026. Built from the
class's own rows alone, the line on /metals ran straight from $… on 04/10/2025 to today's live $0, showing over a
year of a slow fall that never happened. It also dropped to $0 for one day where a recorded $0 sat in the middle of
the holding.

`classTrend()` (`selectors/classTrend.ts`, tested) makes every recorded day (any class) a point and replays the
class's quantities from the log:
- a recorded value is used, unless it is $0 while something was held, which counts as a missed measurement
- no row while nothing was held → 0
- no row while something was held → `null`, so the line breaks (`connectNulls` is off) and the tooltip says
  "not recorded"

`lastMeasuredDate()` drives the "today's point is a live estimate" caption. `TrendVolumeChart` takes `ClassTrendPoint[]`.
The Dashboard's charts still use `valueOverTime` + `breakSeriesAtGaps`.

### Donut labels

`DistributionPieChart` (by asset / sector / wallet) and `NestedDonut` name every slice beside it — ticker, share and
(when the card is wide enough) value — on a leader line, with no legend underneath. Both lay the labels out with
`utils/donutLabels.ts` (`sliceMidAngles` + `layoutDonutLabels`: each side's labels form a column ordered by slice height
and are pushed apart until `gap` px clear), because per-slice labels pile on top of each other for thin slices. By-asset
donuts show the top 10 and fold the rest into one slice labelled `Other (N)` (`distributionWithinClass`, default limit 10).

### Crypto page: one total, one P&L

The banner (Net capital invested / Current value / Overall P&L) and the overview card below it (Total Crypto / Total P&L)
used to disagree. (1) A coin with no live feed is valued at its *average cost*, and each wallet averaged over its own trades,
so Σ wallets ≠ the whole class by a dollar or so; wallet values now take the whole-class price for such coins and the
"All" card shows `liveCryptoTotal` itself. (2) Total P&L came from `gainLossByClass` — per-trade flows over non-stablecoin
assets — which was ~$… off the capital view because every coin-to-coin swap is valued at both ends and stablecoin balances
sit outside it. For the whole Crypto class (no wallet selected) Total P&L is now **current value − (deposits − withdrawals)**,
the banner's number; unrealized stays the held coins' avg-cost gain/loss and realized is the remainder. A single wallet keeps the
per-trade figure (wallet-to-wallet transfers make "deposits − withdrawals" meaningless there).

### Crypto categories and the two-ring "category & asset" donut

`utils/cryptoCategories.ts` maps every coin the app can price to one of 12 categories (Layer 1, Layer 2, DeFi,
Liquid staking & restaking, Interoperability, Oracles & infrastructure, AI & data, Gaming & NFT, Meme, Exchange,
Stablecoins, Other). An explicit value in `AssetDef.sector` (the "Category" select in Wallets & Assets, shown instead
of Type/Sector for Crypto) wins; an unknown coin is "Other". A test fails if a coin in `COINGECKO` has no category
(GRAM excepted — ambiguous ticker), so adding a coin means categorising it. The Crypto page (both the single-wallet
and "All wallets" views) has an **Allocation by category & asset** card: `distributionByCategoryAndAsset()` →
`CryptoCategoryChart` → `NestedDonut` (the generic two-ring donut the stock "type & sector" chart now also uses via
`InstrumentSectorChart`). The category also shows under each coin's ticker in the holdings tables.

### Bilingual description, references, and automatic news (Stock/Crypto only)

`AssetDef` (`src/types/index.ts`) carries `descriptionEn`/`descriptionUa` and a
`references: {label, url}[]` list, alongside the original single-language
`description` field. `hasRichDetail(assetClass)` (`src/utils/assetCategories.ts`,
currently `['Stock', 'Crypto']`) decides which treatment an asset gets — every other
class (Cash, Metals, Land, UA, Debt) is a wallet balance or manual holding, not a
researchable instrument, so it keeps the original single `description` textarea with
no references or news. `AssetForm.tsx` shows the EN/UA pair + a references editor
only when `hasRichDetail` is true, seeding `descriptionEn` from the legacy
`description` the first time a rich-detail asset is edited (so pre-existing notes
survive the switch) and clearing all three rich fields if the asset is reclassified
back to a non-rich class. `AssetDescriptionCard.tsx` (`src/components/assets/`) is the
shared detail-page renderer for both cases, with an EN/UA tab toggle (falling back to
the legacy `description` as "English" when neither bilingual field is set) and the
reference chips below it.

**News** (`AssetNewsCard.tsx` + `src/hooks/useAssetNews.ts` + `src/utils/assetNews.ts`)
is Bing News RSS (`bing.com/news/search?...&format=RSS`), fetched through the dev
proxy (`/bingnews` in `vite.config.ts` — no CORS headers, same reasoning as
Nasdaq/Yahoo in `quoteFeeds.ts`). This was the third source tried, not the first:
Google News RSS (the obvious free/no-key candidate) was rejected because its
`<description>` is just the headline repeated next to a `<font>` source tag — no real
summary text at all; CryptoCompare's news API (real `body` summaries) now 401s
"API key required" for every request since it was folded into CoinDesk's API; Finnhub's
`company-news` has real summaries too but requires a key with no anonymous tier.
Bing News RSS was the one verified (live, via `curl`) to need no key/signup *and*
carry a genuine plain-text summary per story. `newsFeedUrl()` passes an asset-class
qualifier (`"BTC crypto"` / `"AAPL stock"`, or `"криптовалюта"`/`"акції"` for the `uk`
language) plus Bing's `mkt`/`setLang` locale params; `parseBingNewsRss()` unwraps
Bing's `apiclick.aspx?...&url=<real article>` redirect links to the actual article
URL rather than sending the user through a tracked hop, and reads the namespaced
`<News:Source>` tag via `getElementsByTagName` (a plain `querySelector('source')`
can't match a prefixed tag name in an XML document). Choosing `mkt=uk-UA` genuinely
returns some Russian-language results in practice — that's Bing's own Ukraine-market
mix, not a parsing bug.

Results are cached per `symbol:lang` in `localStorage['investment-news-cache']`
(`src/utils/newsCache.ts`, 7-day max age, same "keep last known, mark stale on a
failed refetch" pattern as `priceCache.ts`) — not part of the backup export, same
reasoning as the price/FX caches. Not on an interval like the price hooks (news
doesn't need 60-second freshness); it fetches on mount/symbol/lang change plus a
manual refresh button.

**Bundled descriptions.** `src/data/assetProfiles.ts` holds hand-reviewed EN/UA text
and links for ~130 Stock/Crypto symbols, generated by `scripts/buildAssetProfiles.py`
(drops dead links). `fillCuratedAssetProfiles` (boot migration, flag
`migration:fillCuratedAssetProfiles:v2` — bump it after adding entries so the fill re-runs) and Settings → "Fill all assets" write it into
`AssetDef` — empty fields only, never over the user's text; the button lists symbols with
no bundled text. Nothing is fetched at view time: an earlier live Wikipedia/Yahoo "About" card was removed (it searched on every visit and came back empty for many tickers). The text was written by models, mostly from memory (only some entries
were checked online), so treat it as a starting point. No LIT/GRAM entry: ambiguous tickers.

---

## Notable files

| File | Purpose |
|---|---|
| `src/components/income/IncomeSyncModal.tsx` | Requests Finance's salary history (`request-income-data` → `income-history`), pre-fills a BRL→USD table per month with an editable rate/override, lets the user bulk-add `IncomeRecord`s |
| `src/components/income/SalaryReceiptListener.tsx` | Always-mounted listener for `salary-receipt` messages; records each as an Income entry for its month (no wallet, no setup), skips months already logged another way, and empties the legacy receipt queue on mount — see § Salary receipts are income |
| `src/pages/AssetClassPage.tsx` | Shared page shell for all 7 asset-class routes; handles live crypto prices, wallet-comparison view, Land purchase-progress UI, stablecoin table splitting — see Known issue below |
| `src/pages/AssetDetailPage.tsx` | Single-asset drill-down: stats, P&L, per-wallet split, price-history chart, transaction list |
| `src/components/assets/AssetDescriptionCard.tsx` | Description + references card — bilingual EN/UA tabs + reference chips for Stock/Crypto, legacy single-field for every other class — see § Bilingual description, references, and automatic news above |
| `src/components/assets/AssetNewsCard.tsx` / `src/hooks/useAssetNews.ts` / `src/utils/assetNews.ts` | "Latest news" card for Stock/Crypto — Bing News RSS via the `/bingnews` dev proxy, cached per symbol/lang in `newsCache.ts` — see § Bilingual description, references, and automatic news above |
| `src/pages/DividendsPage.tsx` | `/dividends` — Dividend-transaction log, monthly income charts (by class and by instrument), by-asset summary |
| `src/components/dashboard/DividendsByInstrumentChart.tsx` | Stacked monthly `Dividend` income by instrument (Stock vs. FII vs. …) — see § Sector chart and FII-vs-Stock dividend split above |
| `src/components/shared/ParentBridge.tsx` | Outbound-only: pushes `summary` (source `orbit-investment`) to the hub when embedded |
| `src/components/shared/RouteBridge.tsx` | Outbound-only: pushes `orbit:route` (source `orbit-investment`) to the hub on navigation |
| `src/hooks/useTheme.ts` | Sends/receives `orbit:theme` (source `orbit-investment`); persists to `localStorage['orbit-theme']` for standalone use |
| `src/hooks/useCryptoPrices.ts` | Polls CoinGecko every 60s for a symbol→USD price map; hardcoded `COINGECKO` symbol→id table and a `STABLECOINS` set pinned to $1 |
| `src/utils/walletColors.ts` | Deterministic per-wallet color (id → palette index via a string hash) — shared by `AssetClassPage.tsx`'s wallet-distribution charts and `TransactionLog.tsx`'s wallet badges, so the same wallet always renders the same color everywhere |
| `src/migrations/` | One-off scripts, each guarded by its own localStorage flag, run only when sync is off (`legacyMigrations.ts`). The ones that imported the owner's own history are not in this repository |

---

## Cross-app communication

This app is embedded in `hub` and talks to it (and, via the hub, to `finance-tracker`)
over `postMessage`. Full protocol details, message shapes, and known gotchas live in the
root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` — read that before adding or
debugging any of this. This app uses one consistent `source: 'orbit-investment'` for
every message it sends (confirmed across `ParentBridge.tsx`, `RouteBridge.tsx`,
`useTheme.ts`, `Sidebar.tsx`, and `IncomeSyncModal.tsx` — no split like finance-tracker's
`'finance-tracker'` vs `'orbit-finance'` inconsistency).

Every send goes through `postToHub()` and every listener starts with `isFromHub(e)`
(`src/utils/orbitHub.ts`) — posts only to the hub's origin, never `'*'`, and ignores
messages from any other origin. `useTheme` also ignores themes other than
`'light'`/`'dark'`.

What this app sends:
- `orbit:theme` — `useTheme.ts`, on local toggle
- `orbit:route` — `RouteBridge.tsx`, on every navigation
- `orbit:navigate` — `Sidebar.tsx`'s `goToOrbit()`, when the "← Orbit" sidebar button is clicked (embedded only)
- `summary` — `ParentBridge.tsx`, on every transactions/assets change, for the hub's own dashboard card
- `orbit:attention` — `SalaryReceiptListener.tsx`, only ever `{pending: 0}` on mount, to clear a badge left by an older build (salary receipts no longer wait on any setup)
- `request-income-data` — `IncomeSyncModal.tsx`, on mount (embedded only), asking the hub/Finance for a fresh salary-history copy
- `savings-contributions` — `SavingsBridge.tsx` (`src/components/shared/SavingsBridge.tsx`),
  on mount and on every transactions/assets/wallets/FX-rate change, and again in reply to
  `request-savings-data` (from the hub or finance-tracker only). Payload: `{ months: MonthlySavings[], wallets:
  {id, name}[] }` — `months` comes from `monthlySavingsContributions()`
  (`src/selectors/savingsSelectors.ts`), one entry per calendar month with a
  `byDestination` breakdown (`{walletId, wallet, assetClass, depositsUSD/BRL,
  netUSD/BRL}`, grouped by `walletId|assetClass`); `wallets` is just this app's
  current non-hidden `Wallet[]` mapped to `{id, name}`, included so finance-tracker
  can offer a wallet picker without a separate round-trip. Consumed by
  finance-tracker's `SavingGoal.linkedWalletId` feature — see its own CLAUDE.md
  § Investment sync.

What this app receives:
- `orbit:theme` — `useTheme.ts` (adopts unless it's the echo of its own message)
- `income-history` — `IncomeSyncModal.tsx`, `source: 'finance-tracker'`, populates the BRL pre-fill table
- `salary-receipt` — `SalaryReceiptListener.tsx`, `source: 'finance-tracker'`; recorded as an `IncomeRecord` for its month, deduped by a `salary-receipt:<id>` note marker, skipped when that month already has income logged another way — see root CLAUDE.md §4
- `request-savings-data` — `SavingsBridge.tsx`, only from `source` `'orbit-hub'` (the hub's forward) or `'finance-tracker'`; re-sends `savings-contributions` immediately

---

## Land: instalments are a purchase, and an unpriced asset has no P&L

`/land` reported **"Realized P&L −$… · sold / withdrawn"** on a plot
nothing had ever been sold out of, while the holdings row showed a blank avg
buy price and a value of $0.00. Three separate causes, all now fixed.

**How Land is recorded** (`src/utils/land.ts`, `saveLandPayment`): an
instalment is a `Deposit` of `paymentBRL / LAND_TOTAL_BRL` units — a *fraction
of the plot* — at a `rate` of `LAND_TOTAL_BRL / brlPerUsd`, i.e. what the WHOLE
plot was worth in USD that day. So `amount * rate` is the dollars actually paid
that month, and a holding's `quantity` is the fraction owned.

1. **`costBasisAcquisitions` now counts Land `Deposit`s**, alongside the Crypto
   ones. They are unit purchases under the model above — real money for a real
   share — and excluding them is what left avg buy price at "—" and cost basis
   at 0 however much had been paid in. The rule still excludes Deposits into
   every other class, where a deposit is cash landing in a broker account
   rather than units bought. (The test that pinned the old behaviour used Land
   as its example of a "non-crypto asset"; it now uses Metals, which is still a
   genuine case of it.)
2. **`applyLandValuation()`** prices the plot at `LAND_TOTAL_BRL × fxRates.BRL`
   — the contract price in today's dollars. It is deliberately not part of
   `applyLiveFxRates`, which never touches cost basis or P&L; Land, like a
   stock, genuinely has both. It returns the holdings untouched when no FX rate
   has loaded, rather than inventing a price. Applied in `AssetClassPage`'s
   live-price pipelines **and in `Dashboard.tsx`**, so the plot counts toward
   the portfolio total and allocation instead of sitting at $0. Note this is
   the contract price converted, not a market appraisal — nobody but the seller
   has ever valued the land.
3. **`gainLossByClass` no longer invents P&L for an asset it cannot value.**
   The guard used to read `if (!isOpen && !hasSales) continue`, whose comment
   said "skip pure buy-and-hold with no current price (e.g. Land)" — but being
   *in* holdings is what let an asset through, so an unpriced buy-and-hold was
   skipped only while it was closed. Land is open, so every dollar paid in was
   counted as an inflow against a $0 open value and surfaced as a realised
   loss. It now tests `hasSales || holding.hasPriceData`: P&L needs either a
   price for what is still held or a sale that already realised it, and money
   paid into something nobody has priced is **not** a loss. `openValue` is
   summed over exactly the same set — counting a skipped asset's value while
   dropping its cost would swap one wrong number for another.

`monthlySavingsContributions` turns an instalment back into reais as `amount × LAND_TOTAL_BRL`,
not through its USD rate, so a savings wallet in Finança linked to the land's wallet shows
exactly what was paid.

The per-row holdings table already showed "—" for these positions ("P&L shows —
for positions without a current price"); the class total now agrees with it.

## Caixinhas are pots inside a wallet, not wallets

A caixinha ("Nubank (Car)") used to be a second `Wallet` with a `parentId`. Only Settings
grouped it under its bank, so every other screen — the Cash tab bar, "By wallet", the Log
badges, the savings picker — showed `NuBank` and `NuBank (Carro)` as unrelated wallets. It
was reported as exactly that: *"it's not a wallet, it's part of my bank — in total it should
just be money in Nubank, and when I click I want to see each caixinha."*

The model now: `Wallet.caixinhas: {id, name}[]` and `Transaction.caixinhaId?`. A transaction
**stays in its wallet** (`walletId` = the bank) and only carries the label, so every
wallet-level selector, tab, chart and total counts caixinha money as the bank's with **no code
of their own** — don't add per-caixinha branches to them. Unset `caixinhaId` = the wallet's
"Main balance".

- **Where it shows.** The "All" tab: one `NuBank` card, nothing about caixinhas (deliberately).
  Pick `NuBank` → `CaixinhaBreakdown` (`components/assets/`): the wallet total on top, a row per
  pot (BRL native + USD + share) that sums to it; clicking a row narrows the *whole page*
  (holdings, log, interest card, overview balance) to that pot. `AssetClassPage` keeps this as
  `caixinhaPick = {walletId, key}` — tied to its wallet so switching wallet drops it — and
  `valueOfTransactions()` prices any slice through the same pipeline as the wallet tabs, which
  is why the rows add up. Debt is excluded (it's per counterparty, not a splittable balance).
  Transaction rows say `NuBank · Carro` (`walletLabel()`); the Log shows a small pill.
- **Managing them.** Settings (wallet row `+`, rename, delete), the card's "New caixinha", and
  the Caixinha picker in `TransactionForm` (only for a wallet that has some; pre-selected when
  the page is narrowed to one; auto-settle legs inherit it). **Deleting a caixinha only removes
  the label** — `clearCaixinha()` puts its transactions back on the main balance, so the
  wallet's total never changes. `addCaixinha` refuses blank / duplicate (case-insensitive) names.
- **Moving money between pots** — `MoveCaixinhaForm`, a Rebalance-Out/In pair on the same
  wallet at the asset's current rate (like `MoveWalletForm`): not a Deposit/Withdraw, so
  `monthlyVolume`, savings contributions and capital flow don't see it, and the wallet total is
  unchanged. `MoveWalletForm`'s "Correct the wallet" clears `caixinhaId` (a pot belongs to its
  wallet); its transfer mode books the legs on the main balance.
- **Migration of the old shape.** `foldCaixinhaWallets()` (`utils/caixinhas.ts`, pure, idempotent)
  deletes each `parentId` wallet, moves its transactions (and staking positions) to the parent
  with `caixinhaId` set, and lists it in `parent.caixinhas` **under the old wallet's id** with
  the bank's name stripped (`NuBank (Carro)` → `Carro`). It runs once at boot
  (`migrations/foldCaixinhaWallets.ts`) and on **backup import**
  (`backup.ts` → `applyImport`), so an older export doesn't bring the sub-wallets back.
- **Why the id is kept.** finance-tracker links savings goals to wallet ids
  (`SavingGoal.linkedWalletIds`). `monthlySavingsContributions` therefore reports each caixinha
  as its own destination (`walletId` = the caixinha id, name `NuBank · Carro`), and
  `SavingsBridge` lists caixinhas after their wallet in the `wallets` it sends — a goal linked
  to "NuBank (Carro)" keeps resolving. The month totals are the wallet's, unsplit.
- **React Compiler trap.** `scopedTransactions` in `AssetClassPage` inlines the caixinha test
  instead of calling `caixinhaKeyOf()`: a function call over every transaction looks like a
  possible mutation to the compiler, which then refuses to keep the `useMemo`s depending on
  `scopedTransactions` (`preserve-manual-memoization`). Same note as at the definition.
- Tests: `utils/caixinhas.test.ts`, `store/caixinhas.test.ts` (store actions, the
  wallet-total-equals-sum-of-pots invariant, migration, import), `selectors/savingsSelectors.test.ts`.

## Average cost is a running average — resets when a position closes

`costBasisAcquisitions()` (`portfolioSelectors.ts`) replays an asset's rows in date order (ties in entry order):
a paid acquisition (Buy, Crypto/Land Deposit, unpaired Rebalance-In) adds units and cost; income adds units at zero
cost; any decrease removes the same fraction of units and cost (the average doesn't move); at zero units the pool
resets. A Rebalance pair with both legs in scope is skipped entirely: processing the Out leg alone would empty the
position for a moment and reset the average. It returns `avgCost` (running; the last open position's average when
closed), `costBasis`/`boughtQty` (lifetime totals, the detail page's "invested in total"), `realizedPnL` (each Sell
at the average of that moment) and takes an optional per-row callback that `positionHistory` uses, so
`assetHoldings`, `cryptoAvgCost`, the detail page's tiles and its Position chart all share one replay.

It used to be a lifetime average (every purchase ÷ every unit ever acquired) charged to what is held now, so a
position bought recently still carried the cost of an old, already-closed one and showed a wrong unrealized loss.
Realized P&L changes with it. A wallet move booked as Sell + Buy instead of a Rebalance pair still shows as a sale and
a buy.

## Cash/currency holding valuation — read before touching `assetHoldings`

A currency-class holding (BRL, EUR, CHF, UAH, USDT, and USD itself) is priced at
`asset.currentPrice ?? latestTxn?.rate ?? 1` in `assetHoldings()`
(`src/selectors/portfolioSelectors.ts`) — **except USD, which is always priced at
exactly `1`, never from a stored `rate`**. This was a real bug once: a same-currency
USD deposit (e.g. into a Wise USD wallet) has no meaningful "USD price of 1 USD" for
`TransactionForm` to ask about, so its Rate field defaulted to `0` and nothing required
it to be positive — a single such transaction being the *most recent* for that asset
silently zeroed out the entire wallet's cumulative Cash valuation (the whole holding
then failed the `currentValue > 0.01` filter and vanished from Distribution/holdings
table both). Fixed two ways: `assetHoldings` now hardcodes `USD → 1` and treats a
`rate` of exactly `0` on any other currency as "never recorded" (falls back to `1`
instead of zeroing the holding); `TransactionForm.tsx`'s `isUsdSelfPriced` locks `rate`
to `1` (and shows a plain "rate locked" line instead of an editable field) whenever the
selected asset's own symbol is `USD` and it's priced in `USD` — the USD-only mirror of
the pre-existing `isSelfPriced` case for non-USD same-currency deposits.

Relatedly: the single-wallet view (`AssetClassPage.tsx`, the non-`ComparisonView`
branch) has no standalone "current balance" figure for Crypto (has its own
net-capital/current-value/P&L banner) or Land (has its own purchase-progress bar), but
**did** for every other class until a small balance card was added right above the
Distribution/Trend/Volume chart row — `{selectedWalletId ? walletName : 'Total ' +
assetClass} → formatUSD(totalValue)`. Deliberately excluded for Debt too: its real
total lives in `debtByCounterparty`, not this table's `totalValue`, so showing the
latter there would read as a plausible but wrong number.

## USD stablecoins never ask for a rate

`TransactionForm` locks the rate to $1 for any asset in `STABLECOINS` (USDC, USDT, DAI…) priced in USD — same lock as the USD
cash asset ("1 USDC = $1.00 — rate locked"). Before, a withdrawal of USDC was saved with the blank default `rate: 0`, i.e.
booked at $0.00, and vanished from capital flow / P&L (both multiply amount × rate). The migration
`fixStablecoinZeroRates` (once, flag `migration:fixStablecoinZeroRates:v1`) sets `rate: 1` on existing stablecoin rows whose
rate is 0.

## Yearly Return chart's "today" endpoint — matches the stat card, past years don't

`valueHoldingsAt()` (`src/selectors/returnSelectors.ts`, backing `annualReturns()` /
the `YearlyReturnsChart`) prices an unlisted holding (no market history) from the
*last transaction's `rate`* by default — a genuinely different field from
`asset.currentPrice`, which is what `assetHoldings()` (and every stat card built on
it) treats as the current mark. Updating `currentPrice` without booking a matching
transaction — the app's normal manual mark-to-market workflow for unlisted Stock — is
exactly the case that made these two silently diverge (a real gap once found this way:
a chart's "End: $…" next to a stat card's "$…" for the same holdings on the
same day).

Fixed narrowly: `valueHoldingsAt()` takes an optional `today` param, threaded from
`annualReturns()`'s own `today` argument. The fallback prefers `asset.currentPrice`
**only when `date === today`** — i.e. only the live, still-running year's endpoint.
Every past year's Start/End (Dec 31 of a closed year, etc.) keeps using the last
transaction rate known as of that historical date, since `currentPrice` has no
history and using it there would misrepresent the past, not just correct the present.
Don't remove the `date === today` guard to "simplify" this — that's the whole point.

## Dashboard's snapshot charts now extend to today, not just the last import

`investment-snapshots` **used to be** import-only — nothing wrote a `Snapshot` row
day to day, so any chart built straight from `snapshots` stopped dead wherever the
last import/migration left it, sometimes weeks or months back. The Dashboard now
records one (see § Snapshots are recorded daily), but the live-today workaround
below still matters: it covers the window before the first record of the day lands,
and any history imported from a source that trails behind.
`AssetClassPage.tsx`'s own single-class Trend chart already had an inline workaround
for this (`trendIsStale`/`lastRecordedDate`/append-a-live-point-for-today); Dashboard's
four snapshot-driven charts ("Value over time", "Portfolio composition over time",
"Dominance" — which reuses the same stacked series — and "Portfolio vs. benchmark" —
which reuses `history`) didn't have it, so they visibly stopped over a month before
"today" with no indication why.

Generalized the same trick into two shared selectors in `portfolioSelectors.ts`:
`withLiveToday(series, today, liveTotal)` (for `ValueOverTimePoint[]`) and
`withLiveTodayStacked(series, today, liveTotalsByClass)` (for `StackedTimelinePoint[]`)
— both no-ops once the recorded series already reaches `today`, otherwise append one
point built from currently-live data. `Dashboard.tsx` computes `liveTotalsByClass` by
summing `holdings` per `assetClass` and separately setting `.Debt` from
`totalDebtOutstanding` (Debt isn't in `holdings` at all — see § Cash/currency holding
valuation and `assetHoldings`'s own comment). Both live-point cards show the same
"Last recorded snapshot {date} — today's point is a live estimate." caption
`AssetClassPage` uses, driven by one shared `historyIsStale`/`lastRecordedDate` pair.

**Non-obvious gotcha, don't undo it:** `valueOverTime()` sums a snapshot date's
`totalValueUSD` across **every** class present that day, including `Debt` — which is
recorded as a positive magnitude, not netted against assets. `total`
(`totalPortfolioValue(holdings)`) deliberately excludes `Debt` (same reason as above).
So the live "today" point for the single-line "Value over time" chart must use
`total + totalDebtOutstanding`, not `total` alone — using `total` alone would make the
live point dip below where the recorded series leaves off, purely from a units
mismatch, not a real portfolio change.

**Also don't re-wrap `history`/`stackedTimeline` (or their downstream
`filteredHistory`/`filteredStackedTimeline`/`benchmarkComparison`/
`filteredBenchmarkComparison`) in `useMemo`:** they depend on `liveTotalsByClass`/
`totalDebtOutstanding`, which are plain per-render values (matching `total`/
`allocation`/`debts` elsewhere in this component) — the React Compiler's
`react-hooks/preserve-manual-memoization` lint rule errors on a manual `useMemo`
whose dependencies it can't prove are stable across renders. These values are cheap
to recompute (a handful of array passes over holdings/snapshots), so the fix left the
whole `history`/`stackedTimeline` chain as plain expressions and let the compiler's
own auto-memoization handle it, rather than fighting the rule with deeper manual
memoization of every upstream value.

## Snapshots are recorded daily, not just imported

Every time-series chart on the Dashboard (Value over time, Portfolio composition,
Dominance, Portfolio vs. benchmark) is built from `Snapshot[]` — and **nothing in
the app ever wrote one**. The store had `importSnapshots` and nothing else, so the
series ended wherever the last spreadsheet import left it. Measured on real data:
the last recorded day was 2026-07-28 and the app was being used on 2026-10-02, a
**66-day hole**. Every chart ran flat to July and then jumped straight up to the
live "today" point — months of contributions compressed into one vertical step
that reads as "no progress, then a spike", which is exactly how it was reported.

`recordDailySnapshot(date, totalsByClass)` (`snapshotStore.ts`) writes one row per
asset class for `date`, **replacing** any rows already stored for that day. Replace,
not append: it runs on every Dashboard mount, and `valueOverTime` sums every row for
a date, so appending would report a portfolio several times too large by the end of
an afternoon. Classes worth ~$0 are dropped, matching the imported history, which
only ever carried rows for classes actually held that day — writing zeroes would
make `stackedValueOverTime` draw a band for something that isn't there.

`Dashboard.tsx` calls it from an effect gated on the same `priced` flag the hub
valuation uses: before a real CoinGecko response lands, `holdings` is still the
cost-basis estimate, and persisting *that* bakes a wrong number into permanent
history rather than into a figure the next render replaces. It passes
`liveTotalsByClass`, which already includes `Debt` as a positive magnitude — the
same convention the imported rows and `valueOverTime` use.

**The pre-existing gap is drawn as a break, not a line.** `breakSeriesAtGaps()`
inserts a point carrying only a `date` inside every stretch longer than
`GAP_THRESHOLD_DAYS` (7, so a laptop shut for a weekend is not flagged); the
missing value key makes Recharts lift the pen there. This matters more than it
sounds: a straight segment across 66 unmeasured days is visually identical to a
portfolio that sat still, which is exactly how it was read and reported. Both
Dashboard charts apply it, and `StackedTimelineChart` deliberately exempts gap
markers from its 300-point down-sampling, or the break would vanish on a long
series. `longestRecordingGap()` drives the matching caption: *"The line breaks
between 28/07/2026 and 02/10/2026 (66 days): no snapshots were recorded then, so
there is nothing to plot — the portfolio was not standing still."*

### Rebuilding a gap — automatic, deposit-aware (REBUILD_VERSION 2)

`HistoryRebuilder` (mounted in `App.tsx` next to `ParentBridge`, so it runs on
any page, including inside the hub's background iframe) fills the longest gap
in measured snapshots **by itself** — once per page load, only when a gap day
lacks a current-version rebuilt row. The Dashboard caption shows progress while
it runs, then labels the stretch as reconstructed. Settings → *Missing history*
shows status and offers a forced re-run. Both go through `runRebuild()`, which
ignores a second call while one is in flight; status lives in the non-persisted
`useRebuildStatus` store.

This replaced a button-only v1 that had two real faults. The user never found
the button, so the chart never changed. And v1 pinned any class it couldn't
price credibly to its boundary *total*, so **a R$ … deposit in August never
appeared** — the opposite of what was asked for (quantities move, prices don't).

The method, in `src/selectors/rebuildSnapshots.ts`:

- **Quantities are exact**, replayed from the transaction log day by day.
- **Prices**: CoinGecko daily history for crypto (keyless tier: **90 days
  max**, and longer windows fail outright rather than shortening), Nasdaq
  `/historical` for US tickers, the dated FX API for currencies and Land.
- **Unpriceable holdings (B3) are valued at cost**, not left out. Leaving them
  out turned every B3 purchase into an apparent loss: the BRL that paid for it
  leaves the priced cash balance while the shares vanish. At cost, the two legs
  cancel.
- **Calibration at the boundary**, per class:
  - *trusted* (rebuilt/measured within `MAX_TRUSTED_RATIO` 1.5): `value =
    rebuilt + offset`. The offset is **additive** — v1 multiplied, so with a
    1.38× factor every deposited dollar showed as $1.38.
  - *untrusted*: `value = measured boundary value + classFlows()` — no price
    movement, but every deposit, purchase, withdrawal and fee on its own day.
    A purchase settled inside the same class nets to zero.
  - `Debt` is never calibrated; it is exact.
- FX for a day the API can't answer carries the previous day's rate.

Rows are `estimated: true` with ids `rebuilt-v2-…`. `daysNeedingRebuild()`
treats a gap day without a **current-version** row as still missing, so bumping
`REBUILD_VERSION` replaces older output automatically — that is how v2 replaced
v1's rows without anyone touching anything.

### Full six-month rebuild (supersedes gap-only calibration)

The gap rebuild above anchored on the last *measured* day and, when its valuation of
Crypto/Stock/Cash disagreed with it (>1.5x), carried that class flat — the flat blocks
reported on the composition chart. `rebuildFullHistory()` (`src/utils/rebuildFullHistory.ts`)
replays the transaction log for the last 200 days at real daily prices with **no
calibration** and replaces measured *and* estimated rows in that window (old rows are
copied once to `localStorage['investment-snapshots-backup-before-full-rebuild']`).
Runs once automatically (flag `migration:fullRebuild:v1`, in `HistoryRebuilder`) and from
Settings → "Rebuild last 6 months". Sources: Binance klines for crypto (**only accepted if
its latest close is within 15% of CoinGecko's live price** — Binance's GRAM/DOGS/GAL/LIT/
BETA/MATIC/OM are different assets), CoinGecko 90d fallback, Nasdaq for US tickers, Yahoo
for B3 (best effort). Before a series starts it uses the earliest close; a symbol with no
history is held flat at today's CoinGecko price, **not cost basis** (cost was 20x off for a
crashed coin and inflated Crypto by $…). The run's `console.warn` line ends with
rebuilt-vs-recorded value per class for today — that comparison is the correctness check.
CoinGecko is called through the dev proxy `/coingecko` first (the browser's own calls get
rate-limited while curl's don't). A run is bounded: Binance in parallel, CoinGecko one
attempt per coin and skipped after 3 failures in a row, Yahoo skipped after 4, FX fetches
have a 15 s timeout (a hung request once stalled a run for 40+ minutes), and
`runFullRebuild` ignores a "running" flag older than 15 min. Progress lines
(`full: prices N/M`) go to the dev log. Validated against DropsTab's 1-year crypto chart:
high 22,660 vs 22,632, May 10 6,877 vs 6,736, low 3,711 vs 3,574, today 6,732 vs 6,736.

**Seeing what happened in someone else's browser.** Every verification of this
feature initially ran in the agent's isolated preview browser, never the user's,
which is how "it works" was reported while the user saw no change. Two things now
close that gap:

- `runRebuild()` emits one `console.warn` line per run — `[HistoryRebuild] start`,
  then `done: N days (from → to), R rows, P priced symbols; market-priced: …;
  flows-only: …` or `failed: …`. Vite forwards browser warnings into the dev-server
  log (`.run-logs/investment-tracker.log` under `run-all.sh`), so
  `grep HistoryRebuild` there shows the outcome in *any* connected browser,
  including the hub's background iframe. `console.log` is not forwarded, which
  is why this uses `warn`.
- A failed run is shown **on the Dashboard caption** with a Retry link, not just
  in Settings. Before, an error left the old "line breaks" caption in place,
  which reads as the rebuild never having happened.

History series are cached per day in `localStorage['investment-price-history-daily']`,
**including failures** (`closes: null`), so a re-run the same day takes seconds
instead of paying CoinGecko's pacing and backoff again.

Validated on a real gap: the rebuilt series continues the last measured value and its far end
reconciles with a value measured live that the rebuild never saw. An injected deposit steps Cash
by exactly its USD value on that day.

## One tooltip style for every chart

All chart popups use `components/shared/ChartTooltip.tsx` — translucent (≈70% opaque + a light blur, so the chart
underneath stays visible), a colour swatch per row, no Recharts default tooltip. Use
`<Tooltip content={<ChartTooltip format={(v, name, entry) => string | [string, string]} />} />` for series
charts (`order`: `stack` = top of chart first and no zero rows, `value` = highest first, `asis`), and `TooltipBox`
for hand-written ones (GainLoss, YearlyReturns). The surface itself is `hooks/useTooltipSurface.ts`. Don't add
`contentStyle`/`itemStyle` tooltips again.

## Performance vs. benchmarks: segment returns, not portfolio value

The card used to rebase total portfolio *value* against an index — which counts every deposit
as growth, so it said nothing about whether the investments were good. It now draws, as
**% change over the chosen period**, six lines the user can switch on/off with chips
(persisted in `localStorage['investment-performance-hidden']`): *My crypto*, *My US stocks*,
*My B3 stocks* (solid) and S&P 500, Ibovespa, Bitcoin (dashed). Config: `utils/performanceSeries.ts`;
glue: `hooks/usePerformanceComparison.ts`; rows: `performanceRows()` in `benchmarkSelectors.ts`
(each series rebased to 0 at its own first point in the window).

`segmentIndex()` (`selectors/segmentReturns.ts`) is a chain-linked **price-return** index over what
was held at the start of each day (`Σ qty(d-1)·p(d) / Σ qty(d-1)·p(d-1)`), quantities replayed from
the transaction log — so deposits/buys/sales never register as gains or losses. Coins or funds no
feed can price are left out of the day's factor. B3 is measured in BRL (like the Ibovespa), the rest
in USD. **Total return**: `Dividend` rows paying out a member (when paid in the segment's currency) and
`Interest`/`Staking Reward` units count as income on the day received, like the Ibovespa (a total-return index)
does; it does not reflect the price paid. Holdings no feed prices are listed under the chart (`skipped`, e.g.
RBFF11, Tesouro Direto, LSE ETFs). B3 history is fetched one ticker at a time, 500 ms apart, with backoff —
an earlier "give up after 4 failures" rule left PRIO3/VALE3/WEGE3 and most FIIs out of the line.
`utils/segmentReturnsFeed.ts` builds the three series and
`useSegmentReturns` stores the result in `localStorage['investment-segment-returns']`: shown
immediately, rebuilt in the background when older than 12 h or the transaction log changed.

**Price sources per segment** (reported 2026-12-16: "Not measured" listed nearly every holding):
- **Crypto:** Binance, then Gate.io (`gateDailyHistoryAll`: keyless, CORS, lists most small caps and keeps
  delisted coins), then CoinGecko (365 days) for what still lacks coverage. Ticker-keyed series are accepted by
  `agreesWithTrades`: the median close ÷ the user's own trade price must be within ⅓–3. The old check compared the
  last close with today's live price, which threw out every coin Binance delisted (TON, HFT).
- **US:** Nasdaq, then Yahoo in USD only (AGGU/VWRA on the LSE, HEI-A). **B3:** Yahoo. `isBrazilian` puts Tesouro
  and Kinea funds in the B3 line; they used to fall into US for lack of a trailing digit.
- **Unlisted or delisted** (Tesouro Direto, Kinea Atlas, RBFF11, IRBO, GRAM): `interpolateTradePrices`, a line
  between the user's own trade prices (converted to BRL at each day's FX for the B3 line), listed under the chart
  as estimated. A single point is not a line, so that holding stays "Not measured" (OM: staking rewards only).
- A fetch failure is not cached as "not listed" for the day. Only a JSON "no data" (Nasdaq), a 400 (Binance,
  Gate) or an empty series is.
- Today's close is replaced by a live quote from the price cache when it is under 2 h old.
- **Production:** `/nasdaq`, `/yahoo`, `/coingecko` and `/bingnews` are proxied by Caddy (`deploy/Caddyfile`,
  `(market)` snippet), with the same headers as `vite.config.ts`. Before that, those paths fell through to
  `index.html` on orbitos.live, so every US and B3 history and every US live quote failed there.

**Trade dots.** Days with a Buy/Sell of a segment member get a small green (net buy) or red (net sell) dot on that
segment's line (`selectors/tradeMarkers.ts`, one per segment+day, auto-settle cash legs excluded). Clicking one
opens `TradePopover`: each trade with units, price, wallet and — for B3 shown in reais (price = stored USD rate ÷
that day's FX) — how the price moved since, against the live price from the Dashboard's holdings.

Benchmarks (`useBenchmarkHistory`) are stored per symbol in `localStorage['investment-benchmark-cache']`
(2023-01-01 onward), refreshed every 15 min, with fallbacks (Bitcoin ← Binance; S&P 500 ← SPY via
Nasdaq). The header marker is green **Live** only when every source is fresh (benchmarks < 30 min,
segments < 12 h and matching the current transactions), else amber **Cached · date**. **Yahoo's dev
proxy sends `User-Agent: Mozilla/5.0`**: it 429s the Chrome-style UA the proxy used to send (and
curl's) — that alone was most of the old "chart is always empty" problem.

## Live prices: B3 + Nasdaq direct, cached to localStorage, held symbols first

The holdings table showed "62 prices couldn't refresh — showing last known" with
most rows blank. **Yahoo Finance was the only quote source, and it had
rate-limited this machine's IP outright** — `Edge: Too Many Requests` from the
chart endpoint, the spark endpoint, and even `v1/test/getcrumb`, through every
proxy, for days. Request volume was one cause (the old code made one request per
symbol plus a retry pass, 100+ per cycle), but batching alone cannot lift a
block already in place: a day after cutting volume ~50x, the block was still
there.

So quotes now come from **the venues that actually list the tickers**, with
Yahoo demoted to a last resort. `fetchStockQuotes()` (`src/utils/quoteFeeds.ts`)
routes each symbol:

1. **B3** (`cotacao.b3.com.br/mds/api/v1/instrumentQuotation/<TICKER>`) for
   Brazilian tickers — the same `/\d$/` rule that already decides a ticker needs
   `.SA`. Covers stocks and FIIs alike, quoted in BRL. No key, no rate limit at
   portfolio scale, **and it sends CORS headers**, so it is called directly and
   keeps working with no dev server at all. `BizSts.cd: "NOK"` or an empty `Trad`
   is B3 saying it has no quote (delisted, illiquid) — an answer, not a failure.
2. **Nasdaq** (`api.nasdaq.com/api/quote/<TICKER>/info?assetclass=...`) for US
   tickers and ETFs, quoted in USD. It keys on asset class and returns
   `{"data": null}` for the wrong one, so shares are tried first and ETFs
   second; most holdings resolve on the first call. No CORS and it wants a
   browser User-Agent, so it goes through the dev proxy (`/nasdaq/*` in
   `vite.config.ts`).
3. **Yahoo** for whatever neither lists — chiefly London-listed UCITS ETFs
   (VWRA, AGGU). One batched `spark` request, so it costs almost nothing even
   while blocked.

Neither B3 nor Nasdaq has a batch endpoint, so these are per-symbol calls run
`CONCURRENCY` (5) at a time — affordable here in a way it never was with Yahoo:
measured, seven B3 tickers take ~1.6s even sequentially, and neither venue
objects to a handful of concurrent requests. Measured end to end on a 60-symbol
portfolio: **52 priced**, the remainder being holdings with no market listing
anywhere (Tesouro Direto, Kinea Atlas), a delisted ETF and FII, and the two LSE
lines only Yahoo covers.

Yahoo's transport still matters as the fallback: `yahooFetch` tries the
dev-server proxy (`/yahoo/*`, same origin, this machine's IP) before the public
CORS proxies, which are variously dead, paid, quota'd after a handful of calls,
or permanently rate-limited by Yahoo for sharing one egress IP with everybody —
all verified live, not inferred. `yahooSparkQuotes` batches 40 tickers per call
and infers currency from the suffix only where it is certain (`.SA` → BRL,
`-USD`/suffixless → USD); `.L` is deliberately excluded, because the LSE quotes
some lines in USD and others in pence and reading that wrong is a 100x error.

Three further pieces, unchanged in spirit from when Yahoo served everything:

3. **Prices persist** — `src/utils/priceCache.ts` keeps the last known price per
   feed (`stock`/`crypto`/`metal`) in `localStorage['investment-price-cache']`
   with a fetch timestamp, dropped after 90 days. All three hooks seed their
   initial state from it, so the table paints real numbers on first render
   instead of a column of "—" that may never fill. Cached values start marked
   **stale** — they're real prices, just not confirmed this session — which is
   exactly what the existing grey `stale` tag already means. Writes merge, so a
   partial refresh never erases a good price. Not included in the backup export;
   it's derived data, same as the FX cache.
4. **Held symbols first** — `heldFirstSymbols()` (`src/selectors/priceFetchOrder.ts`)
   orders symbols with a non-zero quantity ahead of closed positions, so a
   partial success is a useful one. The quantity it reads comes from
   transactions only, **never from a live price**: this list feeds the hooks'
   own fetch key, so an order that shifted as prices arrived would re-fetch on
   every response, forever.

Two smaller guards that exist for the same request-volume reason:

- **`answered` vs. `fallbackAnswered`** separate three situations that all look
  like an empty quotes map: "the venue answered and has never heard of Tesouro
  SELIC", "everything is down", and "B3 and Nasdaq are fine but Yahoo is
  blocked". The third matters because the slow per-symbol pass is **Yahoo-only**
  (`yahooChart`'s `meta.currency` is what resolves an LSE line's quote
  currency), so it is gated on `fallbackAnswered`, not on any feed having
  answered. Gating it on the union was a real bug: with Yahoo blocked and the
  other venues healthy, AGGU and VWRA were written off as "unlisted" for a week
  when in truth nobody had asked.
- **`investment-price-unlisted-v2`** remembers symbols with genuinely no listing
  (Tesouro Direto, hedge funds, a delisted ETF) for a week, so they stop being
  retried through the slow path every cycle. The `-v2` suffix abandons entries
  written by the build that had the bug above rather than trusting them. The
  per-symbol pass is also capped at `MAX_FALLBACK_LOOKUPS` (10) per cycle.
- **`staleTrackedSymbols` is intersected with `liveTrackedSymbols`**
  (`AssetClassPage`). Each hook seeds its stale set from the persisted cache,
  so on `/stocks` the crypto hook returns ~60 stale crypto symbols it was never
  asked to refresh; a raw union turned "8 prices couldn't refresh" into "72",
  counting another asset class's cache against this page.
- **`MIN_REFETCH_GAP_MS`** (60s) throttles *background* cycles, keyed on
  `symbolsKey` **and `fxBRL`** — not on time alone. StrictMode's double mount
  fires the effect twice and the second pass is waste, but `fxRates.BRL` arrives
  a moment after mount and a cycle that ran without it must be redone: every BRL
  quote is dropped for want of a conversion rate. Throttling on time alone left
  the whole Brazilian half of the portfolio unpriced — the exact bug this keying
  prevents. "Refresh prices" passes `force` and is never throttled.

**Refresh already starts when you open the class tab**, not when you pick a
wallet: the symbol list comes from `classAssets` (every wallet in the class), so
the hook's mount effect fires on `/stocks` itself. What changed is that you now
*see* something immediately, from the cache, instead of waiting out the fetch.

**Still per-symbol:** `useAssetPriceHistory` (the Yearly Return chart) makes one
`yahooChart` call per symbol. It goes through the dev proxy now, but batching it
the same way — `spark` accepts `range`/`interval` alongside multiple symbols —
is the obvious next reduction in request volume if rate-limiting resurfaces.

## Live Stock/Crypto/Metal prices: keep-last-known, live/stale tag, manual refresh

`useStockPrices`/`useCryptoPrices`/`useMetalPrices` (`src/hooks/`) used to overwrite
a symbol's cached price with `null` the moment a single fetch attempt failed —
one rate-limited or dropped request wiped a perfectly good price back to a blank "—"
in the holdings table, with no way to force a retry short of waiting for the next
15-minute (stock) / 60s (crypto) / 5-minute (metals) interval tick. All three now:

- **Never null out a known-good price.** A failed attempt is tracked in a separate
  `staleSymbols: Set<string>` the hook also returns — `prices[symbol]` keeps
  whatever was last fetched successfully, `staleSymbols.has(symbol)` says whether
  that value is still confirmed-fresh or left over from an earlier successful cycle.
- **Expose `refresh(): void`** — the same function the mount effect and interval
  call, so a manual "Refresh prices" button can force an immediate retry instead of
  waiting out the interval. Internally this needed a generation-counter ref (not a
  plain `cancelled` boolean) since `refresh()` can now start a second cycle while an
  interval-driven one is still mid-flight for a large (60+ symbol) Stock portfolio.
- **`useMetalPrices` exports `METAL_SYMBOLS_WITH_LIVE_PRICE`** — the set of symbols
  it actually has a live feed for (currently just `Gold`), so callers can tell "this
  asset can be live-priced" from "this asset was simply never meant to be" without
  duplicating the endpoint list.

`AssetClassPage.tsx`'s single-wallet/whole-class holdings table (the `showCategories`
grouped view, not `ComparisonView` — see below) uses this to show, next to each
priced holding's Current/Live price: a small green **live** tag when the price is
confirmed-fresh, or a grey **stale** tag (with a tooltip explaining the last refresh
failed) when it's a kept last-known value. The tag only appears for symbols actually
tracked by one of the three live-price hooks (`liveTrackedSymbols` — the union of
`cryptoSymbols`/`stockSymbols`/`metalSymbols` for the current class) — a Land/UA
holding, or a Stock priced only via a manually-entered `asset.currentPrice`, never
gets a "stale" tag, since it was never meant to be live-tracked and showing one would
misread as "trying and failing" rather than "priced by hand, by design". A small bar
above the table (only rendered when `liveTrackedSymbols.size > 0`) shows "N prices
couldn't refresh — showing last known" / "Prices up to date" plus the manual refresh
button, wired to whichever of `refreshCryptoPrices`/`refreshStockPrices`/
`refreshMetalPrices` are relevant to symbols this page actually tracks.
**`ComparisonView` (the "All wallets" tab) does not have this bar or tag yet** — the
reported bug was specifically the single-wallet view, so that's as far as this fix
went; extend the same pattern there if it's needed.

**Historical note (superseded by § Live prices above, which replaced the
public-proxy-only transport with the dev-server proxy and batching):** this bug wasn't really
about single, transient fetch failures — every configured CORS proxy in
`src/utils/yahoo.ts`'s `PROXIES` list (`proxy.cors.sh`, `corsproxy.io`,
`api.allorigins.win`) was independently dead (DNS no longer resolving / serving a
marketing page instead of proxying / hanging until connection timeout — verified live
with `curl`, not just inferred), so *every* Stock/FII live price lookup was failing,
not just some. Replaced with `proxy.corsfix.com`, verified working end-to-end (proxies
a plain `example.com` fetch correctly, and forwards Yahoo's real response — including
Yahoo's own 429s — rather than failing at the proxy layer itself). It needs a real
`Origin` header, which curl doesn't send by default but every browser `fetch()` already
does, so no code-side header needs adding. See the comment above `PROXIES` for the
live-test command to run before ever swapping this list again — several dead options
looked completely plausible from their landing pages alone. Deliberately kept to a
single entry: a dead second proxy doesn't fail fast, it hangs for the full request
timeout on *every* symbol that fails proxy #1, which compounds badly across a 60+
symbol Stock portfolio fetched sequentially (see `useStockPrices`'s own rate-limit
comment). Yahoo was still observed intermittently 429-ing requests arriving through
corsfix's shared egress IP during testing — a shared-IP problem inherent to any free
public proxy, which the "keep last known + stale tag + manual refresh" UI fix above is
what actually makes tolerable, since no proxy swap fixes shared-IP rate limiting for
good.

## `NumberInput` used to drop a value if you submitted before blurring it

`NumberInput` (`src/components/shared/NumberInput.tsx`) is the decimal-input control
behind every fractional numeric field in the app — Amount, Rate, "Price in {currency}"
and Commission in `TransactionForm.tsx`, plus the fields in `AssetForm.tsx`,
`StakingForm.tsx`, and `MoveWalletForm.tsx`. It used to keep the typed text in local
`raw` state while focused and only call the parent's `onChange` — the thing that
actually updates e.g. `TransactionForm`'s `commissionAmount` — **on blur**.

That's a real bug, not just a theoretical one: pressing Enter inside a text input
submits its `<form>` directly, without blurring the input first (the input keeps
focus) — so `onChange` never ran, and the field's just-typed value was silently
discarded; the submit handler read whatever `value` prop already was (`0` for a
field nobody had touched before). This is exactly what made a lot of recent Buy/Sell
trades end up with no linked `Comission` transaction (see "Recent transactions" is
every type" above for the linked-transaction shape) even though a
real commission was typed in: `TransactionForm`'s Commission field is the last
numeric field before the Note field and the Add/Save button, so it's the one most
likely to still be focused — and about to lose its typed value — when a fast typist
hits Enter to save instead of clicking. Amount/Rate/Price were less visibly affected
only because normal tabbing/clicking between several fields blurs each one along the
way; Commission, being last, often never got that blur.

Fixed by having the input commit a parsed value to `onChange` on every keystroke
(`handleChange` calls a new `commit()` helper), not just on blur — blur now only
flips `editing` back to `false` so the field redisplays the formatted `value` instead
of the raw typed string. `raw` is still kept separately for what's *displayed* while
focused (so a value mid-typed as `"5."` doesn't get reformatted out from under the
user before they type the digits after the decimal point) — only the *commit* path
changed, not the display behavior. Verified end-to-end: typing into a fresh
Commission field and calling `form.requestSubmit()` in the same tick (no blur event
fired at all, replicating an Enter-key submit) now creates the full
Buy + `Auto: funds` Sell + `Auto: commission` Comission trio; before the fix, the same
sequence produced only the Buy + Sell pair with no Comission leg. Don't move the
parse-and-commit call back into `handleBlur` alone — that's the exact regression.

## Cash "By currency" card

`/cash` "All" tab (`ComparisonView`), under "By wallet": `CurrencyExposureCard`
(`components/assets/`) ← `currencyExposure()` (`portfolioSelectors.ts`, tests in
`selectors/currencyExposure.test.ts`). The whole Cash class across every wallet, grouped by
currency symbol, valued through `applyLiveFxRates` like the wallet tabs: a donut plus a row per
currency with the native amount, USD value and share. Negative/dust balances are left out of the
split. Each currency has a fixed colour (`CURRENCY_COLORS`). A non-ISO code (USDT) is formatted as
a plain number, because `toLocaleString` throws on it. The card is only on the multi-wallet view:
with one funded wallet the page's own "Distribution" donut already is the currency split.

## Exchange rates strip (Dashboard)

Dashboard header row, left of the Time range: `components/dashboard/FxRatesStrip.tsx` (a compact ticker:
one pill per pair, a live dot and a refresh icon; quote time and source are in each pill's tooltip) ← `hooks/useLiveFxQuotes.ts` ←
`utils/liveFxQuotes.ts`: live USD→BRL and USD→UAH with the day's % change. Source: AwesomeAPI
`json/last/USD-BRL,USD-UAH` (intraday, CORS-enabled, no key; uses `bid`, because USD/UAH's `ask` has
a wide retail spread), falling back to the daily fawazahmed0 feed for any pair it misses (shown as
"reference dd/mm", no % change). It polls every 60 s while the tab is visible and keeps the last quotes in
`localStorage['investment-live-fx-quotes']`. It is separate from `useFxRates`, which feeds
valuations from the daily feed. The strip is display-only and changes no valuation.

**One URL per pair, and check each quote's age.** The strip used to request
`json/last/USD-BRL,USD-UAH` in one call. AwesomeAPI's CDN may serve a cached answer for up to
3 days (`stale-while-revalidate=259200`), and that rarely requested combined URL came back
`x-cache-status: STALE`. On 2026-11-03 it showed Monday's 17:04 close (5.4366) all morning, while
`USD-BRL` alone returned 5.49, and the strip still labelled it live. Now:

- `fetchAwesomePair` requests each pair on its own URL.
- If a quote is older than 15 min, it retries once with a per-minute `?t=` cache-buster and
  keeps the newer answer.
- A quote counts as `live` only while it is under 30 min old (`LIVE_MAX_AGE_MS`). Cached quotes
  are re-checked on read.
- The hook merges per pair with `newerQuote`, so a fallback daily rate (dated by the feed's own
  `date`) never replaces a newer intraday quote.

## Market context on a broker tab (Brazil / US)

Selecting a wallet tab on `/stocks` shows `MarketContextCard` (`components/assets/`) for the market
that wallet trades in. `walletMarket()` (`utils/macro/signals.ts`) decides by held value: B3 tickers
and BRL count as Brazil; USD and any other ticker (including IBKR's London ETFs) count as the US.
So XP → Brazil and IBKR → US, with no per-wallet setting.

- **Brazil** (`utils/macro/brazil.ts`, all BCB APIs with CORS):
  - Selic target and its last move (SGS 432, fetched as a 2-year date range, because `ultimos/N`
    caps N at 99, and future-dated rows are ignored)
  - CDI (4389) and IPCA over 12 months (13522)
  - the Focus survey median for the **next Copom** (`ExpectativasMercadoSelic`, looked up by
    `copomMeetingCode` → `R7/2026`) and year-end Selic/IPCA medians
  - the real rate (Fisher)
- **US** (`utils/macro/us.ts`):
  - the fed funds target range, effective rate and last move (NY Fed EFFR `last/300`)
  - 3M/2Y/10Y yields and the 10Y move over about a month (Treasury par-yield CSV)
  - CPI and core CPI year over year, and unemployment (BLS v2, keyless: **25 requests a day per
    IP**, 3 per refresh)
- **Meeting calendars** are hardcoded in `utils/macro/calendars.ts`; neither bank has a keyless API
  for them. Sources are cited there: FOMC 2026–27 from federalreserve.gov (2027 tentative), and
  Copom 2026–27 from the BCB. **Add the next year when it's published.** Once the list runs out,
  the tile says "not scheduled".
- **Signals** (`brazilSignals` / `usSignals`) are fixed-threshold readings, not forecasts:
  - the Focus survey's next-meeting move, and the year-end path when it differs by ≥ 0.5 pp
  - the real rate
  - IPCA against the 3% ± 1.5 target band
  - the 2Y yield against the fed funds midpoint (±0.25 pp)
  - an inverted curve
  - core CPI above 2.5%
  - an unemployment jump of ≥ 0.2 pp
- **Caching:** `hooks/useMacroContext.ts` caches per market in
  `localStorage['investment-macro-cache']`: 1 h for Brazil, 4 h for the US (BLS quota). A refresh
  that misses a field keeps the old value. Each source fails on its own (`settle`), so the card
  shows whatever loaded. The card is collapsible (`investment-macro-collapsed`). Not part of the
  backup (derived).
- Tests: `utils/macro/*.test.ts`.

## Passive income page (`/dividends`)

Sidebar label "Passive income"; the route stays `/dividends`. It used to show `Dividend` rows
only, which left out most of what pays: staking rewards and interest payments.

- **Data:** `selectors/passiveIncome.ts` (pure, tested in `passiveIncome.test.ts`).
  - `incomeEvents()` normalizes `Dividend` / `Interest` / `Staking Reward` rows into one list.
  - Each event gets a **category**:
    - dividends by the payer's instrument (`classifyAsset`): Stock / FII / ETF / Other
    - interest by the class of the asset it landed in: Cash → savings, Stock → broker cash
      (XP BRL, IBKR USD), Crypto → crypto interest
    - staking rewards
  - Each event gets a **source**: the payer for a dividend, the coin for staking, and
    *wallet + currency* for interest. BRL at Mercado Pago and BRL at XP are different sources.
- **Aggregations:**
  - `incomeByMonth`: empty months filled to today, plus a trailing 12-month average.
  - `incomeByYear`: growth against the previous full year; the running year is marked
    `partialMonths` and is not compared.
  - `incomeSummary`: last 12 months vs the 12 before, and year-to-date vs the same date last year.
  - `incomeByCategory`, `incomeByWallet`, `incomeBySource`, `incomeSeasonality` (year × month grid).
- **UI** (`components/passiveIncome/IncomeCharts.tsx`):
  - filters: one type chip (All income / Dividends / Interest / Staking) and a year chip; both
    apply to the whole page, except that the year bars and the grid always show every year
  - KPIs; yield = last 12 months ÷ the Dashboard's last live total (`liveValuationStore`)
  - charts and sources: monthly stacked bars with the average as a line, a donut by type, year
    bars, wallet bars, the month grid, and the top-sources table
  - the payments list, paginated, with edit/delete for every type
- **Value is USD on the day received** (`amount × rate`). Staking rewards are paid in the coin,
  so the page also shows them **at today's price**: last known prices from the price cache
  (`readCachedPriceMap('crypto')`), stablecoins at $1, and coins without a price left out and
  counted.
- **Data caveats shown on the page, not hidden:**
  - rewards recorded at a $0 rate are flagged "no price", and sources with any get a `*`
  - a negative income row (a correction imported as `Interest`) is shown in red and left as is.
- **The DOGS price bug this page exposed:** `COINGECKO.DOGS` was `'dogs'`, an unrelated coin
  quoted at $44.68. TON's DOGS is `'dogs-2'` ($0.00003). That turned a small DOGS reward balance
  into a six-figure value. Fixed, with a test in `hooks/coingeckoIds.test.ts`. When adding a coin, check the
  id against the chain you hold it on, not the ticker.
- `DividendsByInstrumentChart` and `monthlyDividendsByInstrument` are no longer used by this page.

## Asset detail page (`/asset/:assetId`)

Built to answer "how is this position doing" first; reference material is out of the way.

- **Back returns to where you came from** — the wallet tab, caixinha and scroll position. `AssetClassPage` keeps
  the wallet tab / caixinha in the URL (`?wallet=<id>&pot=<key>`, written with `replace` so tab clicks don't add history)
  instead of `useState`, which died with the page. `NavMemory` (mounted in `Layout`) remembers the last non-asset view in
  `sessionStorage` and each history entry's scroll, restoring it on Back/Forward for up to 4 s while the page fills in
  (scroll is tracked on every scroll event: by the time a navigation commits, the shorter new page has already clamped
  `scrollY`). The Back button calls `navigate(-1)`, or opens the remembered view when there's no in-app history (a pasted
  link), and is labelled from it (`viewLabel`: "Stock · XP", "Passive income"…).
- **News is on demand**: a "News" header button (Stock/Crypto) opens `AssetNewsDrawer`, a side panel. `AssetNewsCard`
  only mounts while it's open, so nothing is fetched unless asked. The description is clamped to two lines ("Read more").
- **Live price for every class**, not just crypto: the page runs the same hooks as the class pages for its one symbol
  (`useCryptoPrices` / `useStockPrices` / `useMetalPrices` / `useFxRates` + `applyLandValuation`). A tag says `live`,
  `cached` (last known, refresh failed) or `manual` (`asset.currentPrice`). A closed position isn't in `assetHoldings`, so the
  page builds an empty holding for it.
- **Hero**: market value, unit price, unrealized P&L, share of the Dashboard's last live total, per-wallet split bar, and a
  **Total return** box = unrealized + realized + income, over everything ever invested.
- **Stat tiles** (`selectors/assetInsights.ts`, tested): held, average cost (with price vs avg), cost basis, realized P&L
  (each sale at the running average at that moment, see § Average cost is a running average), income received, yield on cost, holding period,
  buy range.
- **Income over time** (shown when the asset has paid anything): `assetIncomeEvents` attributes a dividend to its payer via
  `sourceAssetId` (the row sits on the BRL/USD it landed in) and interest/staking to the asset they're paid in. Monthly
  stacked bars + accumulated line; zero-filled to today only while the position is open. **Yield is per unit**: each
  payment ÷ units held just before it (`unitsHeldBefore`), summed over 12 months, ÷ avg cost / ÷ current price — dividing
  by today's position instead inflated CPTS11 to 17% after two sales.
- **Charts card** with tabs: Trade prices (each transaction, plus avg-cost and current-price lines) and Position
  (units held as a step area on a real time axis, running avg cost on the right axis).
- **Transactions** include dividends this asset paid (they live on the cash asset), with All / Trades / Income / Other
  chips and 20-row paging.

## Wallet return & plan (selected wallet on a class page)

Pick a wallet tab (e.g. `/stocks?wallet=<XP>`) and `WalletReturnCard` (`components/assets/`) appears under the overview
card. It answers "how fast does this wallet grow when I deposit every month, and where does that get me". The math is in
`selectors/walletPerformance.ts` (pure, tested in `walletPerformance.test.ts`).

- **Annual return = XIRR (money-weighted).** The one yearly rate that turns every external flow, on its own date, into
  today's value (Actual/365, like a spreadsheet's `XIRR()`; Newton with a bisection fallback). This is the user's own
  return, deposit timing included, and the rate the plan compounds at. "Gain ÷ money put in" is shown only as a sub-line:
  with monthly deposits it always understates, because last month's deposit has barely had time to earn.
- **Holdings performance = TWR (time-weighted)**, from `linkedReturn` / `linkedReturnDetail` (`returnSelectors.ts`):
  every flow day is its own one-day sub-period (deposits earn from the start of their day, withdrawals leave at its end),
  so each stretch is measured on the money actually invested in it and the factors are multiplied. It is annualised over
  the **days actually measured**, not the calendar span, so months with an empty wallet don't dilute it ("while invested").
- **Materiality.** A stretch whose capital is under 5% of the most the period held *for at least a week* (`MATERIAL_SHARE`)
  is left out of the percentage; its money still counts in the R$ gain. "For a week" keeps a one-day in-and-out spike
  from setting the bar. Stretches whose base is under 5% of their own scale are skipped too (a cent of noise on the
  crumbs left after emptying a wallet read as ±100%).
- **Yearly % (table and the overview card's bars) is the same linked TWR per calendar year**, starting at 0% from the
  31 Dec value — no longer one Modified Dietz over the year. Reported on a wallet where most of the money was
  withdrawn early in the year after a small gain, with small deposits later: it showed a huge yearly %; three causes, all fixed:
  1. Dietz divides the gain by the year's *average* capital (small once the money had left), so a ~4% quarter read as
     a ~50%/yr pace. Linking measures each stretch on the money in it.
  2. Linked naively, big % moves on the crumbs left later weighed as much as the quarter on the full amount.
     Materiality, above, leaves those stretches out of the %.
  3. Valuations between month-ends looked ahead (see below), putting January's whole move on 4 January.
  Now the year reads a small % next to a small gain. The old method also over-weighted mid-year deposits (13.3% vs the
  true 10% in the test case). The R$ gain column is unchanged in method (value end − value start − money put in).
- **Valuations between month-ends.** `closeOn` (`utils/priceHistory.ts`, used by the class page's `priceLookup`) places a
  Yahoo monthly bar at its month-end (it's dated the 1st but its close is the month's last; the running month's bar sits
  at today) and interpolates linearly between closes. `closeAtOrBefore` read "2026-01-01 → close" as known on 1 Jan.
- **Unlisted holdings** (Tesouro, funds, gold with no feed) are interpolated between the last trade before and the first
  trade after the date (`unlistedPrice` in `valueHoldingsAt`), instead of held flat at the last trade. Flat, a bond's
  whole accrual landed on the day it was sold. So a past year's figure can shift once a later trade exists, and the gold
  test's +$241 gain is now spread across 2024–2026 instead of appearing on the sale day.
- **Under 365 days nothing is annualised** (GIPS rule): both figures become the return over the period, labelled so.
- **External flows** (`externalFlowValue` in `returnSelectors.ts`, shared with `annualReturns`): Deposit/Withdraw and
  Rebalance-In/Out. Buy, Sell, Dividend, Interest, Staking Reward and Comission stay inside the wallet and count as
  performance. **Rebalance legs are valued at market on their date**: `MoveWalletForm` books the source's *average cost*
  as `rate`, so `amount × rate` understated an appreciated transfer and showed the difference as a fake gain in the
  receiving wallet (this also changed `annualReturns` for scopes with transfers).
- **Currency.** USD by default; a toggle offers the wallet's own currency (`walletNativeCurrency`, BRL for XP), remembered
  in `localStorage['investment-wallet-return-currency']`. In BRL, a BRL deposit is exactly its reais `amount` and values
  are divided by that day's `fxAt('BRL')`, so XP's figure is free of the BRL/USD swing. `annualReturns` takes the same
  optional `currency` argument (its `*USD` field names then hold that currency).
- **Today** is the page's live balance (`totalValue`, ÷ live FX in BRL), so *Value now* equals the overview card's balance.
  Earlier points are month-ends from `valueHoldingsAt` (now exported) with the page's `priceLookup`, i.e. monthly Yahoo
  closes; unlisted holdings fall back to their last traded price and that share is disclosed.
- **Plan lives on its own page, `/plan`** (sidebar "Plan"; the card only has a "Plan ahead →" link to
  `/plan?scope=<wallet[:caixinha]>`). It was moved off the wallet page as too noisy there. The planner needs figures only
  the class page can compute (live prices, price history), so the card publishes them per scope, in USD and the native
  currency, to `walletPlanStore` (`planInputsFrom`, rounded so republishing is stable; skipped while price history is
  loading). A wallet appears on `/plan` once its tab has been opened; the page shows the date of its figures and links back
  to refresh them. Same pattern as `liveValuationStore` → hub.
- **Planner** (`components/plan/PlanAhead.tsx`): monthly compounding, deposit at each month-end (`futureValue`, checked
  against the annuity formula). Defaults: monthly deposit = median net deposit of the last 12 full months (months with
  none count as 0, so one lump sum doesn't set it); rate = the XIRR; 10 years. Pessimistic/optimistic = rate ∓ the
  standard deviation of complete calendar-year returns, clamped to 2–10 pp, ±3 pp with fewer than two full years
  (`scenarioSpread`). Optional goal → `monthsToTarget`. Overrides are per scope and currency in
  `localStorage['investment-wallet-plan']`; "Reset to my numbers" clears them. Figures are nominal (before inflation).
- **Not shown** for Crypto wallets (no per-wallet valuation history, same as the yearly bars) or on the "All" tab.
  Not yet: a benchmark line (same deposits into CDI / Ibovespa) — `useMacroContext` already has CDI, and
  `useBenchmarkHistory` the Ibovespa.

## Accounts: shared data

The portfolio is **shared** by Vadym and Joyce through `sync-server` (root `CLAUDE.md`
§ Accounts and sync; `src/sync/appSync.ts` lists the synced keys; `investment-live-valuation`,
a price cache, is not synced). `main.tsx` boots the sync first and loads App afterwards;
the ~40 one-off migrations now live in `src/legacyMigrations.ts` and run **only with sync
off** (the server's copy is already migrated, and a fresh browser would re-import every
history batch). The sidebar shows `SyncStatusBadge`.

## Language (i18n)

English and Brazilian Portuguese; see the suite CLAUDE.md § Language for the shared parts (`src/i18n/lang.ts`, `LangSwitch`, the hard-coded-text test).

- Text lives in `src/i18n/dict/*.ts` (`defineDict(en, pt)`), one file per area (`a-*` and `b-*` from the original split), each registered in `DICT_PARTS` in `src/i18n/index.ts`. To add a string: add the key to the area's dict in both languages, call `t('key', {vars})` at render time (`_one`/`_other` for counts).
- `main.tsx` calls `initLang({ source: 'orbit-investment', … })` and re-mounts the tree per language (`LangRoot`). The EN | PT switch sits next to the theme toggle in the sidebar/drawer.
- Stored values stay English and are labelled only on screen: asset classes and transaction types via `utils/labels.ts`, instruments/sectors via `instrumentLabel`/`sectorLabel` (`utils/assetCategories.ts`), crypto categories via `cryptoCategoryLabel`, income kinds via `components/assets/assetLabels.ts`, passive-income categories via `components/passiveIncome/incomeCategoryLabel.ts`. Unknown (user-made) values show as typed. Stored notes ("Transfer A -> B", caixinha moves) stay English.
- Bundled asset descriptions: `data/assetProfiles.ts` (EN/UA, copied into the asset) plus `data/assetProfilesPt.ts` (PT, shown in the description card's PT tab only while the English text is still the bundled one — `bundledPtDescription`). A test keeps the two symbol lists equal.
- Month names use `locale()`; money and number formatting never change with the language.
