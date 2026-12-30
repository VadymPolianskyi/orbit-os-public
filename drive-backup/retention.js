// Backup file names, and which ones to remove. Pure: runner.js does the deleting.
const NAME = /^orbit-(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z\.tar\.gz$/;

const nameFor = (date) => `orbit-${date.toISOString().slice(0, 19).replace(/:/g, '')}Z.tar.gz`;

/** When a backup was made, from its name, or null for a file that isn't one of ours. */
function timeOf(name) {
  const m = NAME.exec(name);
  if (!m) return null;
  const ms = Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * The names to remove. Kept: everything younger than `keepDays` (0 = no limit), the newest
 * `keepAtLeast` whatever their age (so a long outage can't empty the folder), and the last
 * backup of each of the latest `keepMonthly` months. Files that aren't ours are never listed.
 */
function toRemove(names, { keepDays, keepAtLeast, keepMonthly }, now) {
  if (!keepDays) return [];
  const all = names
    .map((name) => ({ name, at: timeOf(name) }))
    .filter((b) => b.at !== null)
    .sort((a, b) => b.at - a.at);
  const keep = new Set(all.slice(0, keepAtLeast).map((b) => b.name));
  const months = new Set();
  for (const b of all) {
    if (now - b.at <= keepDays * 86400000) keep.add(b.name);
    const month = new Date(b.at).toISOString().slice(0, 7);
    if (!months.has(month) && months.size < keepMonthly) {
      months.add(month);
      keep.add(b.name);
    }
  }
  return all.filter((b) => !keep.has(b.name)).map((b) => b.name);
}

module.exports = { nameFor, timeOf, toRemove };
