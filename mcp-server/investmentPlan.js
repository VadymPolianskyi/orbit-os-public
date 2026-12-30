// Investments → Plan: a wallet projected forward. Ports of investment-tracker's selectors/walletPerformance.ts
// (projectGrowth, monthsToTarget) and components/plan/PlanAhead.tsx (keep in step). The wallet's own figures are
// the ones the app published last (`investment-wallet-plan-inputs`); what the person typed instead is
// `investment-plan-overrides`, by `<scopeKey>|<currency>`.
const { InputError, st, slice, patch, compact, round, fromIndex, ymIndex, ymKey, parseYm } = require('./lib');

const monthlyRate = (annual) => (1 + Math.max(annual, -0.99)) ** (1 / 12) - 1;

function futureValue(start, monthly, annualRate, n) {
  const r = monthlyRate(annualRate);
  if (Math.abs(r) < 1e-12) return start + monthly * n;
  const g = (1 + r) ** n;
  return start * g + monthly * ((g - 1) / r);
}

function monthsToTarget(start, monthly, annualRate, target) {
  if (start >= target) return 0;
  for (let n = 1; n <= 1200; n++) if (futureValue(start, monthly, annualRate, n) >= target) return n;
  return null;
}

/** What the page works with: the typed figure where there is one, else the wallet's own. */
function assumptions(inputs, typed) {
  const own = {
    monthly: Math.round(inputs.monthly),
    ratePct: Math.round((inputs.annualRate ?? inputs.timeWeighted ?? 0.08) * 100 * 10) / 10,
  };
  return {
    own,
    monthly: typed.monthly ?? own.monthly,
    ratePct: typed.ratePct ?? own.ratePct,
    years: Math.min(50, Math.max(1, typed.years ?? 10)),
    target: typed.target ?? 0,
  };
}

function project(inputs, typed, today) {
  const a = assumptions(inputs, typed);
  const start = inputs.currentValue;
  const rate = a.ratePct / 100;
  const at = (n) => ({
    putIn: round(start + a.monthly * n),
    pessimistic: round(futureValue(start, a.monthly, rate - inputs.spread, n)),
    expected: round(futureValue(start, a.monthly, rate, n)),
    optimistic: round(futureValue(start, a.monthly, rate + inputs.spread, n)),
  });
  const months = a.target > 0 ? monthsToTarget(start, a.monthly, rate, a.target) : undefined;
  const { year, month } = parseYm(today);
  const reached = months > 0 ? fromIndex(ymIndex(year, month) + months) : undefined;
  return compact({
    currentValue: start,
    using: { monthly: a.monthly, ratePct: a.ratePct, years: a.years, target: a.target || undefined },
    typedByThePerson: Object.keys(typed).length ? typed : undefined,
    walletsOwn: { ...a.own, underAYearOfHistory: inputs.shortHistory || undefined },
    atTheEnd: at(Math.max(0, Math.round(a.years * 12))),
    byYear: Array.from({ length: Math.floor(a.years) }, (_, i) => ({ inYears: i + 1, ...at((i + 1) * 12) })),
    target: months === undefined ? undefined : months === null ? 'not within 100 years at this pace' : compact({ months, around: reached && ymKey(reached.year, reached.month) }),
  });
}

const scopesOf = (doc) => st(doc, 'investment-wallet-plan-inputs').byScope || {};

function planView(doc, { scopeKey } = {}, today) {
  const scopes = scopesOf(doc);
  if (scopeKey && !scopes[scopeKey]) throw new InputError(`no plan for "${scopeKey}" (investment_plan without scopeKey lists them)`);
  const typed = st(doc, 'investment-plan-overrides').byPlan || {};
  return {
    note:
      'Each wallet projected forward in its currencies: putting in `monthly` at the end of each month at ratePct a year, both the wallet\'s own (walletsOwn) unless the person typed others. pessimistic and optimistic move the rate by how much its past years varied. ' +
      'A projection, not a forecast or advice. figuresFrom is when the wallet was last opened in Investments; a wallet appears here only after that.',
    wallets: Object.values(scopes)
      .filter((w) => !scopeKey || w.scopeKey === scopeKey)
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((w) => ({
        scopeKey: w.scopeKey,
        wallet: w.label,
        figuresFrom: w.updatedAt,
        byCurrency: Object.fromEntries(Object.entries(w.byCurrency).map(([c, inputs]) => [c, project(inputs, typed[`${w.scopeKey}|${c}`] || {}, today)])),
      })),
  };
}

/** Types figures on the Plan page (planOverridesStore); null goes back to the wallet's own. */
function setPlan(data, { scopeKey, currency, monthly, ratePct, years, target }, today) {
  const inputs = scopesOf(data)[scopeKey]?.byCurrency[currency];
  if (!inputs) throw new InputError(`no plan for "${scopeKey}" in ${currency} (investment_plan lists them)`);
  const s = slice(data, 'investment-plan-overrides', { byPlan: {} });
  const key = `${scopeKey}|${currency}`;
  const typed = patch({ ...s.byPlan[key] }, { monthly, ratePct, years, target });
  if (Object.keys(typed).length) s.byPlan[key] = typed;
  else delete s.byPlan[key];
  return { scopeKey, currency, ...project(inputs, typed, today) };
}

module.exports = { futureValue, monthsToTarget, planView, setPlan };
