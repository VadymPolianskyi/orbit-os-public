// Builds a short natural-language taste profile from the user's own status
// history (visited vs dismissed — see server.js's my-events endpoints), fed into
// the AI note prompt so the "is this interesting for you" verdict is personalized
// instead of generic. Cold start (no history yet) is handled explicitly rather
// than silently producing an empty/misleading profile.
const MAX_EXAMPLES = 5;

function summarizeByCategory(myEvents) {
  const byCategory = new Map();
  for (const e of myEvents) {
    if (e.status !== 'visited' && e.status !== 'dismissed') continue;
    if (!byCategory.has(e.category)) byCategory.set(e.category, { visited: 0, dismissed: 0 });
    byCategory.get(e.category)[e.status]++;
  }
  return byCategory;
}

function buildTasteProfileText(myEvents) {
  const visited = myEvents.filter((e) => e.status === 'visited');
  const dismissed = myEvents.filter((e) => e.status === 'dismissed');

  if (visited.length === 0 && dismissed.length === 0) {
    return 'Ainda não há histórico suficiente sobre os gostos dessa pessoa — apenas descreva o evento, sem tentar avaliar se é interessante para ela (responda "interesting": null nesse caso).';
  }

  const byCategory = summarizeByCategory(myEvents);
  const categoryLines = Array.from(byCategory.entries())
    .map(([category, counts]) => `${category}: ${counts.visited} confirmados como "fui", ${counts.dismissed} marcados como "não tenho interesse"`)
    .join('; ');

  const visitedExamples = visited.slice(0, MAX_EXAMPLES).map((e) => `"${e.title}"`).join(', ');
  const dismissedExamples = dismissed.slice(0, MAX_EXAMPLES).map((e) => `"${e.title}"`).join(', ');

  const parts = [`Histórico por categoria: ${categoryLines}.`];
  if (visitedExamples) parts.push(`Exemplos de eventos que a pessoa confirmou ter ido e gostou: ${visitedExamples}.`);
  if (dismissedExamples) parts.push(`Exemplos de eventos que a pessoa marcou como "não tenho interesse": ${dismissedExamples}.`);

  return parts.join(' ');
}

module.exports = { buildTasteProfileText };
