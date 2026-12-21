# Orbit suite — QA report (2026-09-22/23)

A deep validation of all six apps and both Express servers. It combined static
audits (cross-app protocol, app logic, test coverage), fixes with regression tests,
and a pass over the running suite in the browser.

Run `./test-all.sh` to reproduce the gate. Per-step logs go to `.test-logs/`.

## Result

| Package | Tests before | Tests after | typecheck | lint | build |
|---|---|---|---|---|---|
| hub | 0 | 122 | pass | pass | pass |
| finance-tracker | 21 | 158 | pass | pass | pass |
| investment-tracker | 52 | 184 | pass | pass (was 16 errors) | pass |
| fitness-tracker | 0 | 166 | pass | pass (no config before) | pass |
| fitness-tracker/server | 0 | 37 | n/a (JS) | n/a | n/a |
| goals-tracker | 0 | 95 | pass | pass (no lint before) | pass |
| event-scout | 0 | 61 | pass | pass | pass |
| event-scout/server | 0 | 74 | n/a (JS) | n/a | n/a |
| **Total** | **73** | **897** | | | |

Every High/Medium fix has a regression test. Each one was confirmed to fail
against the pre-fix code, either on the original file or on a temporary copy of the
old logic, and to pass after the fix.

Note: a second Claude session ("Application functionality review") edited the same
files in parallel during this work, on both days. Its changes were reconciled, not
reverted. Its `orbitHub.ts` became the suite-wide origin helper, and its fixes to
M6, G1, G4, G6, F1 (partly), F2, and investment `liveValuationStore` / event-scout
`ErrorBoundary` are kept and covered by tests.

## Fixed

### Security
| # | Sev | Where | Fix |
|---|---|---|---|
| S1 | High | `event-scout/server/data.json` | A live Gemini API key was in a git-tracked file. The key moved to `server/.env` (`GEMINI_API_KEY`, which takes priority), `data.json` and `.env` are now gitignored, and `data.json` is unstaged from the index. The settings API returns only a masked preview. The committed HEAD never contained the key. |
| S2 | Med | all apps | postMessage used `'*'` with no origin checks. Apps now post and accept only the hub origin (`orbitHub.ts`), the hub accepts only the exact embedded-app origins (`hub/src/utils/origin.ts`), and theme values are validated. |
| S3 | Med | `investment-tracker/.../SavingsBridge.tsx` | Answered `request-savings-data` from any sender. It now requires source `orbit-hub` or `finance-tracker`. |
| S4 | Med | `fitness-tracker/server` | CORS was open to every origin. It's now restricted to `:5178`, `/pending` and `/ack` answer only on loopback, and the webhook is strictly validated with a JSON error handler (F3). |

### Cross-app
| # | Sev | Where | Fix |
|---|---|---|---|
| X1 | High | `hub/src/utils/eventsSummary.ts` | Dismissed events counted as "saved" and "Próximo", and manual events inflated "found". |
| X2 | Med | finance `SalaryModal`, `utils/salarySync.ts` | A receipt was marked as synced to Investment with `amountUSD: 0`. It's now blocked, with an inline message. |
| X3 | Med | investment `salaryReceiptQueue.ts`, `syncSettingsStore` | Salary receipts were lost: a single slot got overwritten, and a cancel discarded the receipt. There's now a persisted queue with dedupe on confirm, and a new `orbit:attention` message drives a hub nav badge. |
| X4 | Med | finance `selectors/hubSummarySelectors.ts` | The hub's "resto" disagreed with the Dashboard, and overdue counts included card charges and bills. |
| X5 | Med | investment `selectors/hubSummarySelectors.ts`, `liveValuationStore` | *Found in the browser pass.* The hub's Investment card showed **$… against a real $…**. The offline estimate values unpriced crypto at average buy price, and it was used on every hub load and whenever the live figure was older than 30 minutes. The last live valuation is now persisted and preferred (flagged `last-live` when stale), and the Dashboard publishes only after a real price response. |

### goals-tracker
| # | Sev | Fix |
|---|---|---|
| G1 | High | `reorderGoals` deleted every unplaced goal and orphaned their sub-goals and tasks. |
| G2 | Med | Goals showed 100% but "in-progress" because empty sub-goals were counted in the status. |

### fitness-tracker
| # | Sev | Fix |
|---|---|---|
| F1 | Med | Apple Health workouts could import twice when an ack failed. Dedupe now uses `syncId`/`externalId` (`utils/workoutSync.ts`). |
| F3 | Med | The webhook rejected numeric strings and accepted Infinity and negative values. |

### finance-tracker
| # | Sev | Fix |
|---|---|---|
| M1 | High | JSON import had no validation and no confirmation, and categories, templates, installments and cards were never restored. It now uses `validateImport` and `backup.ts`, with a PT-BR confirm, and old files still import. |
| M2 | Med | `parseBRL("1500.50")` gave R$ …, and AmountInput stripped a typed `.`. |
| M4 | Med | Dashboard wrote to the store during render. Generation now runs in an effect. |
| M5 | Med | A deleted tax prediction came back. There's now a `skippedTaxMonths` marker. |
| M6 | Med | "today" and `paidDate` used the UTC date, so after 21:00 BRT dates landed a day, or a month, late. |

### investment-tracker
| # | Sev | Fix |
|---|---|---|
| I1 | High | Live FX rates never refreshed because `latest` was cached in localStorage forever. It's now in memory with a 10-minute TTL. |
| I2 | High | Debt totals summed different currencies. They're now netted per wallet and currency. |
| I3 | Med | Crypto acquired via Deposit was missing from average cost. Cost basis is now shared with `cryptoAvgCost`. |
| I4 | Med | Staking, dividend and interest income never showed as profit. |
| I5 | Med | `1,234.56` and `1.234,56` both parsed as 1.234. `parseDecimal` now handles both. |
| I9 | Med | `NumberInput` corrupted tiny quantities: `1e-7` became `17`. |

### event-scout
Several bugs were found during its own pass and fixed with tests:
- Save, dismiss and status errors were swallowed silently.
- The manual-event modal gave no feedback on a bad URL.
- Settings could hang on "Carregando…".
- Events were dropped by the category tab filter.
- `preferences: null` crashed the server.
- Unknown manual-event categories weren't handled.
- Date-only events showed one day early in BRT.
- "amanhã" never matched.

## Deferred (Low, documented and not fixed)
- **goals-tracker:**
  - G3: a day marked fail today still shows yesterday's streak. This is ported behavior, so it's intentionally kept.
  - G5: the week start differs between charts.
  - `topGoal` can pick an unplaced goal once every placed goal is complete.
- **fitness-tracker:**
  - F4: `toDateOnly` uses the UTC date.
  - F5 (remainder):
    - No upper bound on duration or calories.
    - Sub-30-second workouts are stored as 1 minute.
    - Delivered workouts are only pruned on ack.
  - F6: the summary doesn't roll over at midnight.
  - F7: `migrate` ignores the version number.
  - F8: macro targets divide by 0 when TDEE is 0.
  - The loopback-only check has no test (supertest is always local).
- **finance-tracker:**
  - M7: installment sync writes once per month.
  - M8: the card bill never zeroes.
  - M10: going back from January wraps to the same year.
  - M11: chart grid colors are hardcoded in dark mode.
  - M12: whole-store subscriptions.
  - M13: unversioned persist.
  - A skipped tax month can't be restored from the UI.
- **investment-tracker:**
  - I6: UTC "today" (partly addressed).
  - I7: `import*` appends without dedupe.
  - I8: hardcoded 0.19 BRL fallback rate.
  - The redundant `cryptoAvgCost` override in `AssetClassPage`.
- **event-scout:**
  - CityManager: an unhandled load failure, and a state-switch race.
  - Status summary: a removed city stays listed.
  - Saved events: the whole request body is stored.
  - Search: the cooldown starts even when the search fails.
  - Some dark-mode classes are missing.
- **Cross-app:**
  - Summaries go stale across midnight or a month change until the next store change.
  - FitnessBridge re-posts on every render.
  - `hub/README.md` is out of date.
- **Noise:** CoinGecko and Yahoo 429 rate limits in the console. These are external, and the app already keeps the last known price.

## Browser verification (running suite, real data, nothing mutated)
- **Dashboard:** all five hub cards and the "Resumo de hoje" insights fill in, with no app errors in the console. The only errors are external 429s and a React shorthand/longhand style warning.
- **Theme:** toggling in the hub switches the embedded Finance and Investment iframes.
- **Finance resto:** Finance's Resto (R$ …) matches the hub card exactly (X4).
- **Investment total:** the hub's Investment total matches the app's live Dashboard, with no cost-based flash on reload (X5).
- **Fitness server:**
  - Malformed JSON gets a 400.
  - A negative or `"Infinity"` duration gets a 400.
  - `/pending` from `https://evil.example` gets a 403, and from `:5178` a 200 with an exact ACAO header.
- **Event-scout server:** settings reports `geminiApiKeySource: "env"` with a masked preview only.

I didn't exercise anything in the browser that would change real data: goal reorder,
finance JSON import, event dismiss, a valid webhook post, or salary sync. Those
paths are covered by unit, store and supertest tests.
