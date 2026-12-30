# mcp-server — the ChatGPT connector (MCP + OAuth 2.1)

Express, port **8751**; production `https://mcp.orbitos.live/mcp`. Lets ChatGPT (or any MCP
client that does OAuth) read and change the household's data, **as the person who connected
it**. It owns no data: it reads and writes through the apps' own servers.

**It must cover every app.** A feature added to an app (a field, a store, a rule) needs its read and
its write here in the same PR, or ChatGPT gives old or wrong figures. § Coverage lists what is where
and what is left out on purpose.

```bash
npm run dev    # DEV_USER=vadym node server.js → http://localhost:8751/mcp (run-all.sh does this)
npm test       # vitest + supertest; fake backends, no ports
```

## Files
| File | What |
|---|---|
| `server.js` | Express app: SDK `mcpAuthRouter` (metadata, `/register`, `/authorize`, `/token`, `/revoke`), `POST /oauth/consent`, `POST /mcp` (stateless Streamable HTTP, JSON responses, Bearer) |
| `provider.js` | The SDK `OAuthServerProvider`: who signs in, consent, codes, token rotation |
| `oauthStore.js` | `DATA_DIR/oauth.json` (gitignored; `/opt/orbit/data/mcp` in production): clients, pending consents, codes, tokens, **codes and tokens as SHA-256 hashes only** |
| `redirectPolicy.js` | Which apps may connect: exact https hosts (ChatGPT, Claude; `OAUTH_REDIRECT_HOSTS` replaces the list) and loopback. **Registration is open to anyone and the client's name is whatever it says**, so this list is what stops a stranger's "ChatGPT" from receiving the token |
| `consent.js` | The consent page (EN / PT by the person's `ORBIT_PEOPLE` language); names the host the access goes to |
| `backends.js` | sync-server, saude-api, events-api clients; `updateDoc` = read → change → `PUT` with `baseRev`, re-applied on 409 `stale`, **never `force`** |
| `data.js` | Pure functions: every tool's answer, and the write mutations |
| `fitnessWrites.js` | Edit / delete food, log / edit / delete workouts, `checkFood` (calories vs grams × per-100 g and vs 4P+4C+9F) |
| `goalsWrites.js` | Roadmap management (paths, goals, nested sub-goals, tasks, dependencies, links, time, habit links, `createPlan`) and `outline` (derived status/progress, port of goals-tracker `rollup()`); mirrors `goalStore.ts` — keep in step |
| `hobbiesWrites.js`, `hobbyCosts.js`, `hobbyCatalog.js` | Goals → Hobbies (`goals-hobbies`): save several at once, sessions, limits and weights, and the figures of `goals_hobbies` (port of goals-tracker's `utils/hobbies.ts`, keep in step). `hobbyCosts.js`: costs, the year ahead, plan stages and payments in Finança (port of `hobbyCosts.ts`, `hobbyBills.ts`, `hobbyPlan.ts` and Finança's `billsForGoals`). The catalog is its `data/hobbyPresets.ts`; a test fails when they differ |
| `lib.js` | Shared helpers: `InputError`, cents ↔ reais, months, `slice` (a store's state, created when missing), `patch` |
| `financeRules.js` | **Pure ports of finance-tracker's selectors**: countable / payable entries, wallet remainders, faturas and their charges (`caixinhaSelectors`, `cardBillSelectors`, `faturaFollowsCharges`), the caixinha reservation plan, savings per month, Resto and untracked (`monthSelectors`), lessons. Keep in step |
| `financeCards.js` | Card purchases, parcelas (`purchaseInstallmentPlanId`), paying a bill on a card, adiantado, source changes; `followFaturas` re-totals the bills after every change |
| `financeWrites.js` | Budget entries (spend, plan, pay from account / card / wallet / caixinhas / USD, undo, estorno, edit, delete) and caixinha movements |
| `financeMonth.js` | `finance_month` (Resto), `finance_wallet` (Carteiras), `finance_cards`, salary plan and receipts, money sent to a wallet and back, wallet earnings |
| `financeForeignCards.js` | Cards in another currency (`finance-foreign-wallets`): debt, interest, movements. Port of finance-tracker's `foreignWalletSelectors.ts` and `foreignWalletActions.ts` (keep in step) |
| `financeSetup.js` | Categories, credit cards, installment plans, lessons, caixinhas, Poupança (wallets, goals, plan, movements) and their deletes |
| `financeLists.js` | Shopping list and Garagem (costs, km, revisions, consumption, expenses read live from the budget) |
| `financeInsights.js` | `finance_debts`, `finance_budget`, `finance_plans`: ports of finance-tracker's `debtSelectors.ts`, `recurringDebtSelectors.ts`, `categorySpend.ts` (`spendCounter`) (keep in step) |
| `financePlan.js` | Plano por categoria: `finance_category_plan`, `finance_set_category_plan`, and what a new spending leaves in its plan (`categoryPlan` in the answers). Port of finance-tracker's `categoryPlan.ts` (keep in step) |
| `financeManage.js` | Debts (`finance-debts`), recurring bills (`finance-templates`, mirrors `updateTemplate` + `syncTemplateEntries` but never touches paid entries or past months), and `finance_taxes` (port of `taxSelectors.ts`: DAS by income month, paid the next month) |
| `fuel.js` | Car fuel (Garagem): `finance_fuel` / `finance_log_fuel` / `_update_fuel` / `_delete_fuel`. Ports of finance-tracker's `fuelEconomy`, the budget feed's fuel rows and `saveVehicleExpense` (keep in step). `finance_garage` takes its km/L from here too |
| `fuelTank.js` | Odometer readings, pace, and the tank (size, level at each fill-up, now): port of finance-tracker's `fuelTank.ts` (keep in step; a catalog tank size added there goes in `CATALOG_TANKS`) |
| `financeProjects.js`, `toolsProjects.js` | Big plans: document changes and sums (port of finance-tracker's `projectSelectors.ts`, keep in step) and their tools |
| `chatFiles.js` | Files a tool receives (chat, `urls`, `inline`) stored on sync-server, and showing a stored image; big plans and goals use it |
| `fetchFile.js` | Downloads a file from an untrusted address: https, public IPs only (checked by the socket's own lookup), 15 MB, 20 s |
| `uploadTickets.js` | In-memory tickets for `POST /upload/<ticket>` (15 min, 10 files, hashes only) |
| `investmentWrites.js` | `investment_assets`, `investment_holdings` (from the transaction log), asset writes, a single transaction |
| `investmentManage.js` | Trades with their cash / commission / stablecoin legs, transfers, wallet correction, wallets, caixinhas, staking, income, group deletes |
| `investmentPlan.js` | `investment_plan` / `investment_set_plan`: port of `projectGrowth`, `monthsToTarget` and `PlanAhead.tsx` (keep in step) |
| `fitnessExtras.js` | Supplements and recipes |
| `market.js` | `market_rates` (Banco Central SGS + Focus, no key), `market_quote` (Yahoo chart API), `tax_reference` (a dated summary of Brazilian tax rules: **update `TAX_REFERENCE` when the law changes**). Cached 30 min; sends only series codes and tickers |
| `tools.js` | Builds the server per request for the signed-in person and their scopes; registers the base tools |
| `toolsFinance.js`, `toolsApps.js` | The rest of the tools: Finança; Investments, Fitness, Goals, Events and Saúde |
| `people.js` | Copy of `sync-server/people.js` (the suite shares no code) |

## Sign-in flow
1. ChatGPT reads `/.well-known/oauth-protected-resource/mcp` (from the 401 on `/mcp`), then
   `/.well-known/oauth-authorization-server`, registers itself at `/register` (RFC 7591;
   refused unless every redirect address passes `redirectPolicy.js`; at most 200 clients are kept).
2. The person's browser opens `/authorize`. In Caddy, **only `/authorize` and `/oauth/consent`
   are behind tinyauth**, so the person arrives as `Remote-User` / `Remote-Email` (believed only
   from `TRUSTED_PROXIES`, same rule as sync-server; `DEV_USER` on loopback in dev).
3. Consent page: Allow / Cancel, and a checkbox "also allow changes". Unticked → scope `read`
   only and the write tools are not even listed. The checkbox decides, not the scopes the client asked for (ChatGPT asks for "read" and cannot change it), and a refresh keeps what was granted.
4. Code (5 min, one use, PKCE S256) → `/token` → access token (1 h) + refresh token (60 days,
   **rotated** on each use). A token carries the person id; a person removed from
   `ORBIT_PEOPLE` gets 403.

Everything else on `mcp.` is public (ChatGPT has no tinyauth session); Caddy strips the
login headers there.

## Whose data
mcp-server asks sync-server **as the signed-in person** (`Remote-User: <id>`; sync-server
trusts mcp-server's fixed address `172.30.0.11`), so sync-server's own table decides:
Finança and Investments shared, Fitness readable for both but writable only by its owner,
Goals only one's own. Saúde and Events are common to the household, changed only through their own APIs.

**Acting for another household person (`forPerson`).** Joyce's free ChatGPT can't add connectors,
so the household uses one connection. Every Fitness and Goals tool, plus the Finança ones that
record who added something (`PER_PERSON` in `tools.js`), takes `forPerson` (a person id). mcp-server then asks
sync-server **as that person** (`Remote-User: joyce`), so Goals, which sync-server keeps private per
person, becomes readable and writable for anyone connected. The server instructions tell ChatGPT to
use it only when the chat clearly says the change is for that person.

**Fitness planning** (`fitnessPlan.js`): `fitness_set_plan` writes `fitness-goals.state.plan`
(`FitnessPlan`: advice text + the numbers, shown by `PlanCard` at the top of Fitness → Goals) and
sets the numbers where the app reads them: calories/protein as a `goalTargets` row from a date on,
carbs/fat as `daily_carbs` / `daily_fat` goals. Also `fitness_set_targets`, `fitness_set_profile`,
`fitness_add_goal` / `_update_goal` / `_delete_goal` (directions as `utils/goals.ts`),
`fitness_log_body` (every Body field and skinfolds), `fitness_update_body`, `fitness_delete_body`,
`fitness_clear_plan`.

## Coverage
Names say app and action: `finance_*`, `investment_*`, `fitness_*`, `goals_*`, `events_*`, `saude_*`,
`market_*`. `…_save_…` creates without an id and edits with one (only the fields given; `null` clears).
Reads carry `readOnlyHint` and are all a connection without `write` gets; deletes and other changes that
can't be undone carry `destructiveHint`.

| App | Reads | Changes |
|---|---|---|
| Finança: month | `finance_month` (Resto, salary, unpaid bills), `finance_months`, `finance_entries`, `finance_budget`, `finance_reference` | `add_spending`, `add_planned`, `pay_entry`, `unpay_entry`, `refund_entry` (estorno), `update_entry`, `delete_entry`, `set_salary`, `add_salary_receipt` |
| Finança: Carteiras | `finance_wallet` (each person has a wallet; `person` is required on writes) | `send_to_wallet`, `return_from_wallet`, `add_wallet_earning`; spend with `add_spending` + `paidWith: wallet` |
| Finança: cards in another currency | `finance_foreign_cards` | `save_foreign_card`, `add_foreign_card_movement` (spend / payment / interest / topUp), `update_foreign_card_movement`; removed with `delete_entry`, or `finance_delete` (`foreign-card`, `foreign-card-top-up`) |
| Finança: cards, plans | `finance_cards`, `finance_plans`, `finance_lessons`, `finance_debts`, `finance_taxes` | `save_card`, `save_installment_plan`, `add_recurring`, `update_recurring`, `set_lessons`, `add_debt` / `update_debt` / `delete_debt` |
| Finança: caixinhas, Poupança | `finance_caixinhas`, `finance_savings` | `save_caixinha`, `caixinha_guardar` / `resgatar` / `transfer` / `update_movement` / `delete_movement`, `save_savings_wallet`, `save_savings_goal`, `plan_savings`, `add_savings_movement` |
| Finança: Plano por categoria | `finance_category_plan` | `set_category_plan` (several at once) |
| Finança: Compras, Garagem | `finance_shopping`, `finance_garage` | `add_to_shopping_list` (names are enough), `save_shopping_item`, `buy_shopping_item`, `save_vehicle`, `save_vehicle_expense` |
| Finança: setup | `finance_reference` | `save_category`, `save_subcategory`, `move_category`; `finance_delete {kind, id}` deletes everything that has no delete tool of its own |
| Investments | `investment_reference`, `_transactions`, `_history`, `_income`, `_assets`, `_holdings`, `_wallet_returns`, `_plan`; `market_rates`, `market_quote`, `tax_reference` | `add_transaction` (`settleCash`, `commission`, `stablecoinAssetId` book the other legs), `update_transaction`, `transfer`, `reassign_wallet`, `save_wallet`, `save_caixinha`, `add_asset`, `update_asset`, `set_staking`, `save_income`, `set_plan`, `investment_delete {kind, id}` |
| Fitness | `fitness_log`, `fitness_profile`, `fitness_check_food` | food, workouts, body (log / update / delete), `log_recipe`, `save_recipe`, `save_supplement`, plan, targets, profile, goals |
| Goals | `goals_outline`, `goals_roadmap`, `goals_habits`, `goals_hobbies`, `goals_view_image` | paths, goals, plans, sub-goals, tasks, links, `attach_files`, `convert_goal`, `log_time` / `update_time` / `delete_time`, `save_habit`, `delete_habit`, `set_habit`, `link_habit`, `save_hobbies` (several at once), `delete_hobby`, `log_hobby`, `delete_hobby_session`, `set_hobby_preferences` |
| Events | `events_list`, `events_profile` | `set_status`, `rate`, `add`, `remove`, `teach`, `set_city` |
| Saúde | `saude_overview` | medicines, `medicine_info` (accept / reject / restore), packages, doses, documents' details, `delete_document`, `update_person`, `set_expiry_warning` |

**Left out on purpose:** anything that spends on Gemini or OpenAI (Event Scout research and `reflect`,
Saúde classification and document reading, all of `ai-server`: advisors, coach, saved reviews), uploads (except to a big plan or a goal), Fitness progress photos
(pictures of a person's body: not even listed), app settings, API keys, imports and
backups, and price or FX refreshes (each app does its own). `test/server.test.js` checks that no
research call is made.

## Rules worth knowing
Answer conventions: Finança centavos become reais (`…BRL`), Investments are USD (`…USD`),
months `YYYY-MM`, days `YYYY-MM-DD`, `from`/`to` inclusive in either form; long lists are
paginated (`limit` ≤ 2000, `offset`). Answers with derived figures carry a `note` for ChatGPT.

Writes keep each store's `version` and only add or edit items by id, so the apps' three-way
merge (`src/sync/merge.ts`) takes them like any other device's edit; open tabs pick them up on
their next 10 s poll. A refused change throws before the PUT, so nothing is half saved.

- **Nothing is counted twice** (Finança's `countableEntries`): card charges are out of month totals (their
  fatura holds them), and so are spends from a person's wallet (the transfer to it holds them).
  `finance_budget` works by category instead: the purchase counts in its category, the fatura 0, and a
  wallet transfer only for what its spends don't explain.
- **Card purchases**: `followFaturas` keeps the card's faturas equal to their charges, creating a missing
  one, as the app does. Paying a planned bill on a card moves its caixinha reservation to the purchase;
  undoing restores it. A fatura paid above its amount needs `extraToNextFaturas` (adiantado).
- **Refused, with the tool to use instead**: editing a parcela (its plan), changing the amount of a bill
  paid per lesson (`finance_set_lessons`), deleting a category in use (`finance_move_category`).
- **Recurring bills**: paid entries and past months are never touched. Lessons set the amount of each month.
- **Plan by category**: a ceiling, never a refusal. `add_spending`, `add_planned` and `buy_shopping_item`
  answer with `categoryPlan` (what is left, or how much over). Past months can't be changed. The plan's
  answer brings the open shopping list per category, beside the figures and never inside them.
- **Shopping list**: `finance_add_to_shopping_list` guesses the category and estimate from the last time
  the item was on the list or bought, else "Outros"; an item already open is not added twice.
- **Cards in another currency**: a movement holds two amounts, so `finance_update_entry` refuses its amount, date and
  payment. Reais not given come from `market.currencyRates` (the app's own source); with no rate, `amountBRL` is asked for.
  A recurring payment connected to the card (`foreignCardId` on `add_recurring` / `update_recurring`) is charged to it by
  `finance_pay_entry` unless `paidWith: account`; any planned bill can be, with `foreignCardId`. `firstEntryId` turns a logged spend into its first month.
- **Debts**: own currency (a payment without `nativePaidAmount` is converted at the rate actually paid and
  flagged); no live FX quote here, unlike the app.
- **Salary receipt with `toInvestments`**: two documents. Finança is saved first; if Investments refuses,
  the answer says so instead of failing, so nobody logs the receipt twice.
- **Car fuel**: `finance_log_fuel` takes km, fuel (comum / aditivada / premium / etanol), full tank
  yes/no (required: ChatGPT asks) and two of litres / total / price per litre. It writes the Garagem
  expense **and** its linked budget spending in the vehicle's budget category, as the app's "Também lançar
  no orçamento" does. A fuel spending already in the budget is completed with `budgetEntryId` (km etc. go to
  `Vehicle.budgetExtras`), never added twice. An odometer that goes backwards is refused. Ids starting with
  `budget:` are budget entries: their date and amount belong to `finance_update_entry`.
- **Trades**: the legs of a trade share `linkGroupId` and are edited and deleted together.
- **Fitness**: food grams rescale a catalog food, `per100g` corrects the product; a real `caloriesBurned`
  drops `caloriesEstimated`; one body entry per day.
- **Goals**: only the asked person's document; `dependsOn` loops refused. Converting a goal into a sub-goal
  loses its links and files, like in the app.
- **Hobbies**: a new one takes the catalog's typical values for what was not said, and the answer names them
  (`typicalValuesFor`). `experience`, `blockers` and `slots` replace the whole list. A name already there is refused,
  so a repeated call never duplicates the list. `costs` also replaces the list, except that a cost with its own payment
  in Finança can't be dropped by leaving it out without saying what becomes of that payment (`leftOutPayments`); a cost
  can also lose its payment and stay (`disconnectFinance`), and `goals_delete_hobby` takes `financePayments`. Each is
  `removePayment` or `keepPayment`; ChatGPT asks which. Finança's document is only read here: a new or changed payment
  is marked `pending`, one to remove goes in `billRemovals`, and Finança does both when Orbit is next open.
- **Files of goals**: stored as the person they are for (`forPerson`), so only they can open them. Removing a file, or the
  goal, trashes its bytes too (`goalsWriteAndFiles`, after the save). One still only in a browser can't be read or removed here.
- **Resgate**: takes no more than what is left of its guardado, or what is livre (`checkResgate`), like the app.
- **Investments plan**: works from the figures the app published last (`investment-wallet-plan-inputs`), so a wallet never
  opened there has no plan. Typed figures go in `investment-plan-overrides`; null goes back to the wallet's own.
- **Saúde**: `saude_add_medicine` always sends `classify: false`; ChatGPT writes `info` itself with
  `saude_update_medicine`.
- Only the market tools and the foreign card ones (for the exchange rate) reach the internet (`openWorldHint`).

Estornos (refunds, `refundOf`, a negative one-off): `finance_refund_entry` makes one, or corrects it by its own id
(port of `refundEntry` / `updateRefund` / `canRefund`). They are read as kind `refund`,
netted in the card's faturas (`financeRules.cardRefunds`, a port of `caixinhaSelectors.cardRefunds`) and
kept with their purchase: edited with it, deleted with it, dropped when it is un-paid.

Big plans (`finance-projects`, separate from the budget): reads `finance_projects`,
`finance_project_view_image`; writes `finance_save_project` (a whole plan at once), `_save_project_stage`,
`_save_project_house` (which stage builds each part of the house drawing), `_save_project_cost`, `_pay_project_cost`, `_add_project_content`, `_update_project_item`,
`_delete_project_item`. Images and PDFs: `finance_project_attach_files` takes files from the chat
(`_meta["openai/fileParams"]`: ChatGPT sends `{download_url, file_id, mime_type?, file_name?}`), public https
`urls`, or `inline` base64; `finance_project_upload_link` gives an address to POST raw bytes to, for agents with
a shell. The bytes go to sync-server, the row into the document.

## Connecting ChatGPT
ChatGPT → Settings → Apps & Connectors → Advanced → **Developer mode** on → Create connector:
URL `https://mcp.orbitos.live/mcp`, authentication **OAuth**. Sign in to Orbit, Allow. Each
person connects their own ChatGPT; revoke by deleting the connector (or removing the client
from `oauth.json`).

ChatGPT keeps the list of tools it read when connecting: **after a deploy that adds or changes tools,
refresh the connector** (Settings → Apps & Connectors → Orbit → Refresh).
