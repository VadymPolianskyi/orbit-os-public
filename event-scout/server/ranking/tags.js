// Controlled tag vocabulary shared by search (the model tags every event),
// curation (refines the tags), learning (weights per tag) and the frontend
// (src/utils/tags.ts mirrors the ids + PT labels). Tags — not categories — are
// what the ranking learns on: "music" says nothing about jazz vs. funk, a tag does.
const TAGS = [
  'jazz', 'classical', 'rock', 'mpb', 'big_show', 'comedy', 'theater', 'dance', 'cinema',
  'festival', 'sea', 'sunset', 'outdoor', 'romantic', 'free', 'public', 'heritage', 'exhibition',
  'gastronomy', 'family', 'nightlife', 'dj', 'sports_watch', 'sports_do', 'tech', 'workshop',
  'tour', 'religious', 'funk',
];
const TAG_SET = new Set(TAGS);

// Starting point for the taste model, taken from what the user told us directly:
// public/special events, culture, the sea, concerts and big shows, theater,
// festivals, sunset events, comedy and jazz; romantic events; no religious
// events, no funk. Learning moves these with every save/dismiss/visit, and the
// Settings screen can nudge any of them by hand.
const SEED_TAG_WEIGHTS = {
  sea: 2, sunset: 2, festival: 2, comedy: 2, jazz: 2,
  theater: 1.5, big_show: 1.5, public: 1.5, romantic: 1.5,
  heritage: 1, mpb: 1, rock: 1, classical: 1, outdoor: 1,
  exhibition: 0.8, cinema: 0.8, dance: 0.8, free: 0.8,
  gastronomy: 0.5, tour: 0.5, tech: 0.5,
  dj: 0.3, sports_watch: 0.3, sports_do: 0.3,
  workshop: 0, family: 0,
  nightlife: -0.5,
  religious: -2.5, funk: -3,
};

function normalizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const id = t.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (TAG_SET.has(id) && !out.includes(id)) out.push(id);
  }
  return out.slice(0, 8);
}

module.exports = { TAGS, TAG_SET, SEED_TAG_WEIGHTS, normalizeTags };

// PT labels — used in prompts and in learned-profile text (the UI has its own copy).
const TAG_LABELS_PT = {
  jazz: 'jazz', classical: 'música clássica', rock: 'rock', mpb: 'MPB', big_show: 'grandes shows',
  comedy: 'stand-up/comédia', theater: 'teatro', dance: 'dança', cinema: 'cinema', festival: 'festivais',
  sea: 'mar/náutico', sunset: 'pôr do sol', outdoor: 'ao ar livre', romantic: 'romântico', free: 'gratuito',
  public: 'eventos públicos', heritage: 'cultura/patrimônio', exhibition: 'exposições', gastronomy: 'gastronomia',
  family: 'família', nightlife: 'balada', dj: 'DJ', sports_watch: 'assistir esportes', sports_do: 'praticar esportes',
  tech: 'tecnologia', workshop: 'oficinas', tour: 'passeios', religious: 'religioso', funk: 'funk',
};

module.exports.TAG_LABELS_PT = TAG_LABELS_PT;
