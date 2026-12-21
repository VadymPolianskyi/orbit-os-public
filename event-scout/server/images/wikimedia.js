// Venue photo from Wikimedia Commons (free API, no key) — used when neither the
// event page nor the venue page has a usable og:image. A photo of the actual
// theatre / bridge / beach is a much better hint of "what it will be like" than
// a category emoji. Commons images are CC-licensed: the card links back to the
// file page as the credit.
const API = 'https://commons.wikimedia.org/w/api.php';
const TIMEOUT_MS = 5000;
// Generic client name — no personal contact details leave this machine.
const USER_AGENT = 'EventScout/1.0 (personal local event finder)';

// Venues that don't identify a place worth searching for.
const UNSEARCHABLE = /^(online|virtual|a definir|diversos|vários|varios|local a confirmar|n\/a|-)$/i;

function commonsQuery(event) {
  const venue = typeof event.venue === 'string' ? event.venue.trim() : '';
  if (!venue || UNSEARCHABLE.test(venue) || venue.length < 4) return null;
  // "Teatro Álvaro de Carvalho (TAC) - Centro" → "Teatro Álvaro de Carvalho"
  const cleaned = venue.split(/\s[-–—|]\s|\(|,/)[0].trim();
  if (cleaned.length < 4) return null;
  return `${cleaned} ${event.city || ''}`.trim();
}

function pickImage(body) {
  const pages = Object.values(body?.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info) continue;
    if (!/^image\/(jpeg|png|webp)$/.test(info.mime || '')) continue;
    if ((info.width || 0) < 400) continue;
    return { imageUrl: info.thumburl || info.url, imageCredit: info.descriptionurl || 'https://commons.wikimedia.org' };
  }
  return null;
}

async function findCommonsImage(event) {
  const q = commonsQuery(event);
  if (!q) return null;
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6',
    gsrlimit: '5', prop: 'imageinfo', iiprop: 'url|mime|size', iiurlwidth: '960',
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}?${params}`, { signal: controller.signal, headers: { 'user-agent': USER_AGENT } });
    if (!res.ok) return null;
    return pickImage(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { findCommonsImage, commonsQuery, pickImage };
