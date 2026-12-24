// The time of day of a money movement ('HH:MM'), mirroring finance-tracker's utils/entryTime.ts:
// recorded when it is logged on the day it happens; unknown (unset) for any other day.
const { st } = require('./lib');

/** Every dated record of the finance document: [record, its date field, its time field]. */
function dated(data) {
  const movements = (list) => (list || []).flatMap((x) => x.movements || []).map((m) => [m, 'date', 'time']);
  return [
    ...(st(data, 'finance-entries').entries || []).map((e) => [e, 'paidDate', 'paidTime']),
    ...movements(st(data, 'finance-caixinhas').caixinhas),
    ...movements(st(data, 'finance-savings').monthlySavings),
  ];
}

/**
 * Runs `change(data)`, then gives everything it dated (new, or moved to another date) its time:
 * the one it was given, else now when dated today, else none.
 */
function withTimes(data, change, { date: today, time: now }) {
  const before = new Map(dated(data).map(([x, d, t]) => [x.id, { date: x[d], time: x[t] }]));
  const result = change(data);
  for (const [x, d, t] of dated(data)) {
    const old = before.get(x.id);
    if (old && old.date === x[d]) continue;
    const given = x[t] && x[t] !== old?.time;
    if (given) continue;
    if (x[d] && x[d] === today) x[t] = now;
    else delete x[t];
  }
  return result;
}

module.exports = { withTimes };
