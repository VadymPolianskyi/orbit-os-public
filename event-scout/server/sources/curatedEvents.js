// Manually curated fallback for major flagship events whose official sources
// can't be automated right now — see SOURCES.md for why each one is here
// (Cloudflare bot-challenge pages, SPA-only ticketing sites with no accessible
// public API, etc.). This list is deliberately small and hand-maintained —
// update CURATED_EVENTS when you hear about something significant that keeps
// getting missed by the automated sources.
const CURATED_EVENTS = [
  {
    id: 'curated-startup-summit-2026',
    title: 'Startup Summit 2026',
    url: 'https://www.startupsummit.com.br/',
    venue: 'CentroSul',
    city: 'Florianópolis',
    uf: 'SC',
    startDate: '2026-08-26T12:00:00.000Z', // 09:00 Brasília, day 1 of 3
    dateLabel: '26 a 28 de agosto de 2026',
    category: 'professional',
    description:
      'Um dos maiores eventos de tecnologia, inovação e empreendedorismo da América Latina — mais de 200 palestrantes e 10 mil pessoas. Realizado pela ACATE em parceria com o Sebrae Startups, no CentroSul.',
  },
];

function normalizeCityName(name) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

async function fetchCuratedEvents(cityName, uf) {
  return CURATED_EVENTS.filter(
    (e) => e.uf.toUpperCase() === uf.toUpperCase() && normalizeCityName(e.city) === normalizeCityName(cityName)
  ).map((e) => ({
    id: e.id,
    source: 'curated',
    kind: 'event',
    title: e.title,
    url: e.url,
    imageUrl: undefined,
    description: e.description,
    venue: e.venue,
    city: cityName,
    uf: uf.toUpperCase(),
    dateLabel: e.dateLabel,
    startDate: e.startDate,
    category: e.category,
    fetchedAt: new Date().toISOString(),
  }));
}

module.exports = { fetchCuratedEvents };
