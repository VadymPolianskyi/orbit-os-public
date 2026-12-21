// Link check + real-photo pipeline, run at the end of research for every
// event. Every event's link is opened once: a dead page (404, "página não
// encontrada", a redirect to the home page — sources/linkCheck.js) or another
// event's page is replaced by a Google search. Events without an image yet
// (already-known events keep the image they had — see runResearch) then get:
//   1. og:image of the event's own page — only if the page is about this event
//      (a made-up link to another event's page is replaced, see findImage)
//   2. og:image of the venue's site (venueUrl)
//   3. a photo of the venue from Wikimedia Commons
// Events still without a photo get an AI illustration later, lazily, only when
// their card is actually shown (see illustrate.js and the /illustration route).
const og = require('./ogImage');
const wikimedia = require('./wikimedia');
const { pageMentionsEvent, googleSearchUrl } = require('../sources/eventMatch');
const { isDeadPage, pathOf } = require('../sources/linkCheck');

const CONCURRENCY = 8;

const isRealPage = (url) => typeof url === 'string' && !url.startsWith('https://www.google.com/search');

// Gemini sometimes invents a ticket link: a plausible Sympla slug with a
// numeric id that belongs to a different event. Sympla resolves by id, so the
// page loads fine — as "Management 3.0 Foundation Workshop" instead of a comedy
// show. Such a page shares no word with the event, and the site's own canonical
// URL (or the redirect) points somewhere else than the link we asked for.
function isWrongEventPage(event, preview) {
  if (pageMentionsEvent(event, preview.title)) return false;
  const asked = pathOf(event.url);
  const actual = pathOf(preview.canonical || preview.finalUrl);
  return Boolean(asked && actual && asked !== actual);
}

// Returns the fields to merge into the event: an image (+ its source), and —
// when the event's link is dead or turned out to be some other event's page —
// a Google search link in its place, keeping the bad one as brokenUrl so the
// next research run doesn't trust it again (see runResearch). An event that
// already has an image only gets its link checked.
async function findImage(event) {
  const fix = {};
  let pagePhoto;
  if (isRealPage(event.url)) {
    const preview = await og.fetchPagePreview(event.url);
    if (isDeadPage(event.url, preview) || (preview && isWrongEventPage(event, preview))) {
      Object.assign(fix, { url: googleSearchUrl(event), brokenUrl: event.url });
    } else if (preview?.image && pageMentionsEvent(event, preview.title)) {
      // Only this event's own page: a generic page's picture is of something else.
      pagePhoto = preview.image;
    }
  }
  const done = () => (Object.keys(fix).length ? fix : null);
  if (event.imageUrl) return done();
  if (pagePhoto) return { imageUrl: pagePhoto, imageSource: 'event' };
  if (event.venueUrl) {
    const img = await og.fetchOgImage(event.venueUrl);
    if (img) return { ...fix, imageUrl: img, imageSource: 'venue' };
  }
  const commons = await wikimedia.findCommonsImage(event);
  if (commons) return { ...fix, ...commons, imageSource: 'commons' };
  return done();
}

// Mutates the events in place (they're freshly built objects owned by the caller).
async function enrichWithImages(events) {
  const queue = events.filter((e) => !e.imageUrl || isRealPage(e.url));
  let index = 0;
  async function worker() {
    while (index < queue.length) {
      const event = queue[index++];
      const found = await findImage(event);
      if (found) Object.assign(event, found);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
}

module.exports = { enrichWithImages, findImage };
