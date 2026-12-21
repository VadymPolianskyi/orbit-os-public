// AI illustration for an event with no usable real photo — generated lazily
// (only when its card is actually on screen, via GET /api/events/:id/illustration),
// cached on disk forever, and capped per day so a long scroll can't run up the
// bill (~$0.04 per image). The card labels it "Ilustração IA".
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const gemini = require('../ai/geminiClient');

const DAILY_CAP = Number(process.env.ILLUSTRATION_DAILY_CAP) || 30;
const FILE_RE = /^[a-f0-9]{24}\.(png|jpg|webp)$/;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function buildIllustrationPrompt(event) {
  const place = [event.venue, event.city].filter(Boolean).join(', ');
  return [
    'A warm, realistic editorial photograph-style illustration that shows what attending this event feels like.',
    `Event: ${event.title}.`,
    place ? `Place: ${place}, Santa Catarina, Brazil.` : 'Place: Santa Catarina, Brazil.',
    event.vibe ? `Atmosphere: ${event.vibe}` : event.description ? `About: ${event.description}` : '',
    'Show the setting and the mood (light, crowd, stage or scenery) from an attendee\'s point of view.',
    'No text, no letters, no logos, no watermarks, no recognisable real people. Wide 16:9 composition.',
  ].filter(Boolean).join(' ');
}

function fileNameFor(eventId, mimeType) {
  const hash = crypto.createHash('sha1').update(eventId).digest('hex').slice(0, 24);
  return `${hash}.${EXT[mimeType] || 'png'}`;
}

function countToday(illustrations, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
  return Object.values(illustrations || {}).filter((i) => i?.createdAt &&
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(i.createdAt)) === today).length;
}

async function createIllustration(event, { apiKey, cacheDir }) {
  const { mimeType, data } = await gemini.generateImage(apiKey, buildIllustrationPrompt(event));
  const file = fileNameFor(event.id, mimeType);
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, file), data);
  return file;
}

module.exports = { createIllustration, buildIllustrationPrompt, countToday, fileNameFor, DAILY_CAP, FILE_RE };
