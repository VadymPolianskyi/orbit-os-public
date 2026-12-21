// PT-BR date labels often omit the year ("Domingo, 02 de Ago às 17:00"), so we
// infer the year from "now" and roll forward a year if that lands in the past —
// only upcoming events are searched for, so a past-looking date means it wrapped Dec→Jan.

const MONTHS = {
  jan: 0, fev: 1, mar: 2, abr: 3, mai: 4, jun: 5,
  jul: 6, ago: 7, set: 8, out: 9, nov: 10, dez: 11,
};

function rollToFuture(date, now) {
  if (date.getTime() < now.getTime() - 24 * 60 * 60 * 1000) {
    date.setFullYear(date.getFullYear() + 1);
  }
  return date;
}

function parseDateLabel(label, now = new Date()) {
  if (!label) return null;
  const text = label.trim().toLowerCase();

  let m = text.match(/\bhoje\b.*?(\d{1,2}):(\d{2})/);
  if (m) {
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d.toISOString();
  }

  // Not \b after the ã: without the u flag JS treats "ã" as a non-word
  // character, so "amanhã às 20:00" would never match.
  m = text.match(/\bamanh[ãa](?![a-z]).*?(\d{1,2}):(\d{2})/);
  if (m) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d.toISOString();
  }

  m = text.match(/(\d{1,2})\s*de\s*([a-zç]{3})[a-zç]*\.?(?:\s*de\s*(\d{4}))?\s*(?:às|as)?\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const [, dayStr, monAbbr, yearStr, hourStr, minStr] = m;
    const month = MONTHS[monAbbr];
    if (month === undefined) return null;
    const year = yearStr ? Number(yearStr) : now.getFullYear();
    const d = new Date(year, month, Number(dayStr), Number(hourStr), Number(minStr));
    return (yearStr ? d : rollToFuture(d, now)).toISOString();
  }

  return null;
}

// "TODA SEXTA - KARAOQUINTA"-style titles (a recurring weekly slot, e.g. Sexta
// Jazz AF at Villa Romana Shopping) carry no parseable single date — without
// this, they'd only ever show up under "Todos" and get missed. We compute the
// next occurrence of that weekday instead, defaulting to an evening time since
// that's the overwhelming norm for this kind of recurring nightlife/culture slot.
const WEEKDAYS = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};

function stripAccents(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseRecurringWeekday(title) {
  const t = stripAccents(title.toLowerCase());
  const m = t.match(/\btoda[s]?\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)(-feira)?\b/);
  return m ? WEEKDAYS[m[1]] : null;
}

function nextWeekdayOccurrence(dayOfWeek, now = new Date()) {
  const d = new Date(now);
  const diff = (dayOfWeek - d.getDay() + 7) % 7; // 0 = today
  d.setDate(d.getDate() + diff);
  d.setHours(20, 0, 0, 0); // best-effort default — actual time isn't in the title
  return d.toISOString();
}

// Fallback wrapper: try a real parsed date first, then a recurring-weekday guess.
function parseDateWithRecurringFallback(dateLabel, title, primaryParser, now = new Date()) {
  const parsed = primaryParser(dateLabel, now);
  if (parsed) return parsed;
  const weekday = parseRecurringWeekday(title);
  return weekday === null ? null : nextWeekdayOccurrence(weekday, now);
}

module.exports = {
  parseDateLabel,
  parseRecurringWeekday,
  nextWeekdayOccurrence,
  parseDateWithRecurringFallback,
  MONTHS,
};
