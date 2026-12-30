// When the next backup is due. Times are wall-clock times in the person's own time zone.
const MODES = ['off', 'hours', 'daily', 'weekly'];
const HOURS = [1, 2, 3, 4, 6, 8, 12];
const DAY = 86400000;

/** The wall clock in `timeZone` at `ms`, written as if it were UTC. */
function wallAsUtc(ms, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(ms)
      .map((x) => [x.type, Number(x.value)])
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** The instant at which the wall clock in `timeZone` shows `wall` (a wallAsUtc value). */
function fromWall(wall, timeZone) {
  let ms = wall - (wallAsUtc(wall, timeZone) - wall);
  ms = wall - (wallAsUtc(ms, timeZone) - ms); // again: the first guess may sit across a clock change
  return ms;
}

/**
 * The first run after `from` (ms), or null when backups are off. A result in the past means a
 * run was missed (the server was off): it is due now.
 */
function nextRun({ mode, everyHours, at, weekday, timeZone }, from) {
  if (mode === 'off') return null;
  if (mode === 'hours') return from + everyHours * 3600000;
  const [h, m] = at.split(':').map(Number);
  const today = Math.floor(wallAsUtc(from, timeZone) / DAY) * DAY;
  for (let d = 0; d <= 8; d++) {
    const day = today + d * DAY;
    if (mode === 'weekly' && new Date(day).getUTCDay() !== weekday) continue;
    const run = fromWall(day + (h * 60 + m) * 60000, timeZone);
    if (run > from) return run;
  }
  return null;
}

function validTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return typeof tz === 'string' && tz.length > 0;
  } catch {
    return false;
  }
}

module.exports = { nextRun, validTimeZone, MODES, HOURS };
