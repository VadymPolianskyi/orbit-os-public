const { callClaude } = require('./client');
const { buildTasteProfileText } = require('./tasteProfile');

function buildPrompt(event, tasteProfileText) {
  return `Você é um assistente que ajuda o usuário de um app brasileiro de descoberta de eventos (Event Scout) a decidir rapidamente se vale a pena olhar um evento.

Evento:
Título: ${event.title}
Categoria: ${event.category}
Local: ${event.venue || '(não informado)'}
Cidade: ${event.city}, ${event.uf}
Descrição original: ${event.description || '(sem descrição disponível, use apenas o título e a categoria)'}

Perfil de gosto do usuário (baseado no próprio histórico dele de marcar eventos como "fui" ou "não tenho interesse"):
${tasteProfileText}

Tarefa: responda APENAS com um objeto JSON válido, sem markdown, sem cerca de código, exatamente neste formato:
{"interesting": true|false|null, "text": "..."}

Regras:
- "text": em UCRANIANO (obrigatoriamente, mesmo que todo o resto acima esteja em português), curto (1 a 3 frases, no máximo ~40 palavras), explicando do que se trata o evento e dando um veredito pessoal e direto sobre se provavelmente interessa a esse usuário específico, considerando o perfil de gosto dele.
- "interesting": true se provavelmente interessa a esse usuário, false se provavelmente não interessa, null se não há histórico suficiente para avaliar (nesse caso o texto deve apenas descrever o evento, sem tentar prever interesse).
- Não escreva nada fora do objeto JSON. Não use nenhum idioma além de ucraniano dentro de "text".`;
}

function parseResponse(raw) {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned);
  if (typeof parsed.text !== 'string' || !parsed.text.trim()) throw new Error('resposta da IA sem campo "text" válido');
  const interesting = parsed.interesting === true || parsed.interesting === false ? parsed.interesting : null;
  return { text: parsed.text.trim(), interesting };
}

async function generateEventAiNote(event, myEvents) {
  const tasteProfileText = buildTasteProfileText(myEvents);
  const prompt = buildPrompt(event, tasteProfileText);
  const raw = await callClaude(prompt, { maxTokens: 250 });
  return parseResponse(raw);
}

module.exports = { generateEventAiNote, parseResponse };
