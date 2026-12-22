# mcp-server — the ChatGPT connector (MCP + OAuth 2.1)

Express, port **8751**; production `https://mcp.orbitos.live/mcp`. Lets ChatGPT (or any MCP
client that does OAuth) read the household's data and make a few limited changes, **as the
person who connected it**. It owns no data: it reads and writes through the apps' own servers.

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
| `consent.js` | The consent page (EN / PT by the person's `ORBIT_PEOPLE` language) |
| `backends.js` | sync-server, saude-api, events-api clients; `updateDoc` = read → change → `PUT` with `baseRev`, re-applied on 409 `stale`, **never `force`** |
| `data.js` | Pure functions: every tool's answer, and the write mutations |
| `fitnessWrites.js` | Edit / delete food, log / edit / delete workouts, `checkFood` (calories vs grams × per-100 g and vs 4P+4C+9F) |
| `goalsWrites.js` | Roadmap management (paths, goals, nested sub-goals, tasks, dependencies, links, time, habit links, `createPlan`) and `outline` (derived status/progress, port of goals-tracker `rollup()`); mirrors `goalStore.ts` — keep in step |
| `financeWrites.js` | Budget entries (plan, pay incl. from caixinhas and USD, undo, edit, delete) and caixinhas (view, guardar, resgatar, transfer, delete movement); mirrors financialStore / caixinhaStore and refuses app-only cases |
| `financeInsights.js` | `finance_debts`, `finance_budget`, `finance_plans`: ports of finance-tracker's `debtSelectors.ts`, `recurringDebtSelectors.ts`, `categorySpend.ts` (keep in step) |
| `financeManage.js` | Debts (`finance-debts`), recurring bills (`finance-templates`, mirrors `updateTemplate` + `syncTemplateEntries` but never touches paid entries or past months), and `finance_taxes` (port of `taxSelectors.ts`: DAS by income month, paid the next month) |
| `fuel.js` | Car fuel (Garagem): `finance_fuel` / `finance_log_fuel` / `_update_fuel` / `_delete_fuel`. Ports of finance-tracker's `fuelEconomy`, the budget feed's fuel rows and `saveVehicleExpense` (keep in step) |
| `investmentWrites.js` | `investment_assets`, `investment_holdings` (from the transaction log), asset and transaction writes |
| `market.js` | `market_rates` (Banco Central SGS + Focus, no key), `market_quote` (Yahoo chart API), `tax_reference` (a dated summary of Brazilian tax rules: **update `TAX_REFERENCE` when the law changes**). Cached 30 min; sends only series codes and tickers |
| `tools.js` | The MCP tools, built per request for the signed-in person and their scopes |
| `people.js` | Copy of `sync-server/people.js` (the suite shares no code) |

## Sign-in flow
1. ChatGPT reads `/.well-known/oauth-protected-resource/mcp` (from the 401 on `/mcp`), then
   `/.well-known/oauth-authorization-server`, registers itself at `/register` (RFC 7591).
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
Goals only one's own. Saúde and Events are common to the household (read-only here).

**Acting for another household person (`forPerson`).** Joyce's free ChatGPT can't add connectors,
so the household uses one connection. Every Fitness and Goals tool, plus `finance_add_spending` /
`finance_add_planned` (who added it), takes `forPerson` (a person id). mcp-server then asks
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

## Tools
Reads (`readOnlyHint`): `whoami`, `finance_reference`, `finance_months`, `finance_entries`,
`finance_savings`, `finance_debts`, `finance_budget`, `finance_plans`, `investment_reference`, `investment_transactions`, `investment_history`,
`investment_income`, `fitness_log`, `fitness_profile`, `goals_roadmap`, `goals_habits`,
`saude_overview`, `events_list`, `fitness_check_food` (foods whose calories don't add up).

Writes (scope `write`): `finance_add_spending` (a paid quick spending, `isQuickExpense`,
`addedBy` = the person; not card purchases: those have fatura rules), `fitness_log_food`,
`fitness_log_body` (one entry per day, a second call updates it), `fitness_update_food`
(grams rescale a catalog food; `per100g` corrects the product values and recomputes; `null` clears),
`fitness_delete_food`, `fitness_log_workout` (with exercises and sets), `fitness_update_workout`
(a real `caloriesBurned` drops `caloriesEstimated`), `fitness_delete_workout` (deletes carry
`destructiveHint`), `goals_set_habit`
(success / fail / clear), `goals_set_task_status` (keeps `completedAt` in step).

Goals management (scope `write`, own document only; read: `goals_outline`): `goals_create_path` /
`update_path` / `delete_path` (goals become unplaced), `goals_create_goal` / `update_goal` (incl.
`pathId` move or `null` unplace, `position`, `statusOverride`, `dependsOn` on any goal, loops refused) /
`delete_goal` (cascade, unlinks habits), `goals_create_plan` (a goal with nested sub-goals and tasks in
one change; sub-goal `dependsOn` by sibling `key`/title), `goals_create_subgoal` / `update_subgoal`
(move with its subtree, never into itself; `dependsOn` siblings only) / `delete_subgoal`,
`goals_create_task` / `update_task` / `delete_task`, `goals_add_link` / `remove_link` (http(s) only;
files stay app-only), `goals_log_time`, `goals_link_habit`. A refused change throws before the PUT.

Answer conventions: Finança centavos become reais (`…BRL`), Investments are USD (`…USD`),
months `YYYY-MM`, days `YYYY-MM-DD`, `from`/`to` inclusive in either form; long lists are
paginated (`limit` ≤ 2000, `offset`). `finance_months` leaves card charges out (their card bill
holds them), the same rule as Finança's `countableEntries`.

Writes keep each store's `version` and only add or edit items by id, so the apps' three-way
merge (`src/sync/merge.ts`) takes them like any other device's edit; open tabs pick them up on
their next 10 s poll.

More (2026-12): reads `finance_taxes`, `investment_assets`, `investment_holdings`, `market_rates`,
`market_quote`, `tax_reference`; writes `finance_add_debt` / `_update_debt` / `_delete_debt`,
`finance_add_recurring` / `_update_recurring` (amount from a month on, or for given months; skip /
unskip; card-linked templates refused), `investment_update_asset` (descriptionEn/Ua, description,
references or addReferences, instrument, sector, price), `investment_add_asset`,
`investment_add_transaction` (one leg), `investment_delete_transaction` (not linked legs).
The market tools are the only ones that reach the internet (`openWorldHint`).

Car fuel (2026-12): `finance_log_fuel` takes km, fuel (comum / aditivada / premium / etanol), full tank
yes/no (required: ChatGPT asks) and two of litres / total / price per litre. It writes the Garagem
expense **and** its linked budget spending in the vehicle's budget category, as the app's "Também lançar
no orçamento" does. A fuel spending already in the budget is completed with `budgetEntryId` (km etc. go to
`Vehicle.budgetExtras`), never added twice. An odometer that goes backwards is refused. Ids starting with
`budget:` are budget entries: their date and amount belong to `finance_update_entry`.

Budget analysis tools (each answer carries a `note` explaining its numbers, for ChatGPT):
- `finance_debts`: per `Debt`, total / paid / remaining in its own currency (Loan in USD; a payment
  without `nativePaidAmount` is converted at the rate actually paid and flagged), every payment, the
  planned payments from this month on (board entries + template months not generated yet, until the
  remainder is covered), `notYetPlanned…`, payoff month and its basis, and unpaid rows left in past
  months. No live FX quote here, unlike the app. Plus every Dívidas-category template month by month.
- `finance_budget`: per month and category, planned vs spent vs left (Insights → Categorias rule: a
  card purchase counts in its category, the card bill counts 0), with subcategories.
- `finance_plans`: recurring templates for a year month by month, installment plans, card limits.

Finança management (scope `write`, shared document; read `finance_caixinhas`): `finance_add_planned`,
`finance_pay_entry` (partial payments add up; `fromCaixinhas` writes `payment` movements; a USD bill
needs `nativeAmount`), `finance_unpay_entry` (caixinha payments return), `finance_update_entry`,
`finance_delete_entry` (a template month goes to `skippedMonths`, reservations cleaned),
`finance_caixinha_guardar` (one purpose: `forEntryIds` / `faturaYm` / `purchaseEntryId` /
`installmentPlanId`, or livre), `finance_caixinha_resgatar` (`fromDepositId`),
`finance_caixinha_transfer`, `finance_caixinha_delete_movement`. Refused, with a pointer to the app:
card purchases in parcelas, paying on a card, adiantado faturas, tax forecasts, parcelas, wallet
entries, moving a template's month.

Saúde management goes through Saúde's own API (`backends.saude`, its validation, backups and shrink
guard): `saude_add_medicine` (always `classify: false`, never Gemini; ChatGPT writes `info` itself with
`saude_update_medicine`), `saude_update_medicine` / `delete_medicine`, `saude_add_package` /
`update_package` / `delete_package`, `saude_log_dose` / `delete_dose`, `saude_update_document`
(metadata and follow-up; uploads stay in the app).

## Connecting ChatGPT
ChatGPT → Settings → Apps & Connectors → Advanced → **Developer mode** on → Create connector:
URL `https://mcp.orbitos.live/mcp`, authentication **OAuth**. Sign in to Orbit, Allow. Each
person connects their own ChatGPT; revoke by deleting the connector (or removing the client
from `oauth.json`).
