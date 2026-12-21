// The taste brief — one PT text block describing what this user wants, folded
// into every search prompt (ai/geminiClient.js) and every curation prompt
// (ai/curate.js). Three layers, most explicit first:
//   1. what the user typed in Settings (likes / dislikes)
//   2. what reflection learned from their behaviour (ai/reflect.js)
//   3. the numeric model (ranking/learning.js): top/bottom tags, liked venues,
//      examples of titles they rejected
// plus a fixed atmosphere brief (from the user's original curation brief,
// softened: sunset sessions with a DJ in a beautiful spot are welcome).
const { TAG_LABELS_PT } = require('./tags');

const ATMOSPHERE_BRIEF =
  'Valoriza eventos especiais e bem organizados, onde dá para curtir de verdade (ouvir a música, ver o show), ' +
  'paisagens bonitas (mar, orla, pôr do sol), cultura local e eventos públicos. Baladas genéricas e bares lotados onde a ' +
  'música é só fundo interessam pouco — mas sunset sessions e música ao pôr do sol em lugar bonito são bem-vindas.';

function buildTasteBrief({ preferences, learned, learning } = {}) {
  const lines = [ATMOSPHERE_BRIEF];
  const likes = preferences?.likes?.trim();
  const dislikes = preferences?.dislikes?.trim();
  if (likes) lines.push(`Gosta de (dito pela pessoa): ${likes}`);
  if (dislikes) lines.push(`Não tem interesse em (dito pela pessoa): ${dislikes}`);
  if (learned?.likes?.trim()) lines.push(`Aprendido com o uso — gosta de: ${learned.likes.trim()}`);
  if (learned?.dislikes?.trim()) lines.push(`Aprendido com o uso — evita: ${learned.dislikes.trim()}`);

  if (learning?.tagWeights) {
    const sorted = Object.entries(learning.tagWeights).sort((a, b) => b[1] - a[1]);
    const top = sorted.filter(([, w]) => w >= 1).slice(0, 8).map(([t]) => TAG_LABELS_PT[t] || t);
    const bottom = sorted.filter(([, w]) => w <= -1).map(([t]) => TAG_LABELS_PT[t] || t);
    if (top.length) lines.push(`Temas favoritos (em ordem): ${top.join(', ')}.`);
    if (bottom.length) lines.push(`Temas a evitar: ${bottom.join(', ')}.`);
  }
  const memory = learning?.memory;
  if (memory?.venues?.length) lines.push(`Locais de eventos que a pessoa curtiu: ${memory.venues.join(', ')}.`);
  if (memory?.avoidTitles?.length) {
    lines.push(`Exemplos de eventos que NÃO interessaram: ${memory.avoidTitles.map((t) => `"${t}"`).join(', ')}.`);
  }
  return lines.join('\n');
}

module.exports = { buildTasteBrief, ATMOSPHERE_BRIEF };
