// "Is this the same event?" helpers, shared by the cross-facet dedupe
// (server.js dedupeAcrossSources / adoptKnownIds) and the image pipeline's
// "is this page really about this event?" check (images/index.js).
const TZ = 'America/Sao_Paulo';

function normalizeTitle(title) {
  return String(title || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Words that don't identify an event ("show", "de", years…) — ignored when
// comparing titles, so "Camerata apresenta La Serva Padrona" and
// "La Serva Padrona - Camerata" read as the same event.
const TITLE_STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas', 'com', 'por', 'para',
  'the', 'and', 'of', 'apresenta', 'show', 'evento', 'edicao', 'especial', 'ao', 'vivo',
]);

// Words that say what *kind* of event it is, not *which* one. Two events at the
// same venue sharing only "Réveillon" or "Exposição" are not the same event.
const GENERIC_WORDS = new Set([
  'reveillon', 'virada', 'ano', 'novo', 'festival', 'festa', 'exposicao', 'mostra', 'concerto', 'teatro',
  'musica', 'musical', 'noite', 'temporada', 'verao', 'praia', 'queima', 'fogos', 'sunset', 'sol', 'jazz', 'samba',
  'apresentacao', 'espetaculo', 'feira', 'tour', 'passeio', 'oficina', 'workshop', 'sessao', 'abertura',
  'encerramento', 'programacao', 'gratuito', 'gratis', 'ingressos', 'ingresso', 'stand', 'up', 'comedy', 'comedia',
  'copa', 'campeonato', 'jogo', 'santa', 'catarina', 'sc', 'florianopolis', 'floripa',
]);

function titleTokens(title) {
  return new Set(
    normalizeTitle(title)
      .split(' ')
      .filter((t) => t.length > 1 && !TITLE_STOPWORDS.has(t) && !/^\d+[a-z]?$/.test(t))
  );
}

function overlap(a, b) {
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared;
}

const specificOf = (tokens) => new Set([...tokens].filter((t) => !GENERIC_WORDS.has(t)));
const smallLarge = (x, y) => (x.size <= y.size ? [x, y] : [y, x]);
// Each side has a word the other lacks: "Candlelight: Clássicos de Natal" vs
// "Candlelight: Clássicos do Rock" — two sessions of one series, not one event.
const bothHaveExtras = (x, y) => [...x].some((t) => !y.has(t)) && [...y].some((t) => !x.has(t));

// Two titles are the same event when (almost) every meaningful word of the
// shorter one appears in the longer one, and not both have a word of their own.
// When both titles have at least two words that name *this* event (not "Copa",
// "Santa Catarina", "Réveillon"), only those are compared, so "Copa SC:
// Figueirense x Hercílio Luz" and "Copa SC: Figueirense x Joinville" stay two games.
function sameEventTitle(a, b) {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  const sa = specificOf(ta);
  const sb = specificOf(tb);
  const [x, y] = Math.min(sa.size, sb.size) >= 2 ? [sa, sb] : [ta, tb];
  const [small, large] = smallLarge(x, y);
  if (small.size < 2) return normalizeTitle(a) === normalizeTitle(b);
  return overlap(small, large) / small.size >= 0.8 && !bothHaveExtras(x, y);
}

// Calendar day in Brazil — the day the user would say the event is on. The
// UTC day is wrong for anything after 21:00 local (a Réveillon show at 21:00
// on 31/12 is 2027-01-01 in UTC).
function localDay(iso) {
  if (!iso) return 'no-date';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'no-date';
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

const HOUR = 60 * 60 * 1000;
// Same local day, or close enough across midnight (one report says 20:00 on
// 31/12, another "00:00" on 01/01 for the same Réveillon).
function closeInTime(a, b) {
  if (localDay(a) === localDay(b)) return true;
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  return Number.isFinite(ta) && Number.isFinite(tb) && Math.abs(ta - tb) < 12 * HOUR;
}

// The same event reported by two facets with different wording, e.g.
// "Shakira no Réveillon de Balneário Camboriú" vs "Réveillon 2026/2027: Show de
// Shakira e Queima de Fogos na Praia Central": same venue and city, and the
// words that name *this* event (not the venue, city or event type) agree.
function sameVenueSameAct(a, b) {
  if (!a.venue || !b.venue || normalizeTitle(a.city) !== normalizeTitle(b.city)) return false;
  const va = titleTokens(a.venue);
  const vb = titleTokens(b.venue);
  const [vs, vl] = va.size <= vb.size ? [va, vb] : [vb, va];
  if (!vs.size || overlap(vs, vl) / vs.size < 0.8) return false;
  const noise = new Set([...va, ...vb, ...titleTokens(a.city)]);
  const specific = (t) => new Set([...titleTokens(t)].filter((w) => !noise.has(w) && !GENERIC_WORDS.has(w)));
  const sa = specific(a.title);
  const sb = specific(b.title);
  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  if (!small.size) return false;
  const shared = overlap(small, large);
  return shared >= 1 && shared / small.size >= 0.75 && !bothHaveExtras(sa, sb);
}

// Dated events only — undated ones match by exact title in the caller.
function sameEvent(a, b) {
  if (!closeInTime(a.startDate, b.startDate)) return false;
  return sameEventTitle(a.title, b.title) || sameVenueSameAct(a, b);
}

// Does a fetched page look like it's about this event at all? False only when
// the page title shares not a single meaningful word with the event's title
// or venue — e.g. a made-up Sympla link whose id belongs to a different event.
function pageMentionsEvent(event, pageTitle) {
  if (!pageTitle) return true;
  const page = titleTokens(pageTitle);
  const ours = new Set([...titleTokens(event.title), ...titleTokens(event.venue)]);
  return overlap(ours, page) > 0;
}

function googleSearchUrl(event) {
  const q = [event.title, event.city, event.uf].filter(Boolean).join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

module.exports = {
  normalizeTitle,
  titleTokens,
  sameEventTitle,
  sameVenueSameAct,
  sameEvent,
  closeInTime,
  localDay,
  pageMentionsEvent,
  googleSearchUrl,
};
