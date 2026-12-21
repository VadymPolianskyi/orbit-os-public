// Loads a fresh copy of server.js against a throwaway DATA_FILE, with the Gemini
// network call replaced by a fake. Modules are CommonJS and call each other
// through their module objects, so patching before server.js loads is enough.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SERVER_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function clearServerModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(SERVER_DIR) && !key.includes(`${path.sep}node_modules${path.sep}`)) delete require.cache[key];
  }
}

export function makeTempDataFile(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saude-test-'));
  const file = path.join(dir, 'data.json');
  if (data !== undefined) fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

/** generateContent: fake (apiKey, body, opts) => response JSON. key: GEMINI_API_KEY to expose (null = none). */
export function loadApp({ dataFile, generateContent, key = 'test-key' } = {}) {
  process.env.DATA_FILE = dataFile ?? makeTempDataFile();
  if (key) process.env.GEMINI_API_KEY = key;
  else delete process.env.GEMINI_API_KEY;
  clearServerModules();
  const gemini = require('../ai/gemini.js');
  const calls = [];
  gemini.generateContent = async (apiKey, body, opts) => {
    calls.push(body);
    if (!generateContent) throw new Error('unexpected Gemini call');
    return generateContent(apiKey, body, opts, calls.length);
  };
  const classify = require('../ai/classify.js');
  classify.sleep = async () => {};
  const app = require('../server.js');
  return { app, dataFile: process.env.DATA_FILE, calls, store: app.store, worker: app.worker };
}

export function readData(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** A Gemini response with text (and optional grounding sources + usage). */
export function geminiText(text, { sources = [], input = 100, output = 50 } = {}) {
  return {
    candidates: [{ content: { parts: [{ text }] }, groundingMetadata: { groundingChunks: sources.map((s) => ({ web: { uri: s.url, title: s.title } })) } }],
    usageMetadata: { promptTokenCount: input, candidatesTokenCount: output },
  };
}

const L = (pt, en = pt, uk = pt) => ({ pt, uk, en });

export const TYLENOL_INFO = {
  identified: true,
  displayName: L('Tylenol 750 mg (paracetamol)'),
  summary: L('Analgésico e antitérmico.', 'Painkiller and fever reducer.'),
  ingredients: [{ inn: 'Paracetamol', name: L('paracetamol'), amount: 750, unit: 'mg', per: 'unit' }],
  atcCode: 'n02be01',
  drugClass: L('Analgésico'),
  prescription: 'otc',
  form: 'tablet',
  unitLabel: L('comprimido', 'tablet', 'таблетка'),
  scored: true,
  indications: [
    { symptomId: 'headache', role: 'primary', howItHelps: L('Alivia a dor de cabeça.') },
    { symptomId: 'fever', role: 'primary', howItHelps: L('Baixa a febre.') },
    { symptomId: 'not-a-symptom', role: 'primary', howItHelps: L('x') },
  ],
  dosing: [{ population: 'adult', minAgeYears: 12, fixedUnits: 1, intervalMinHours: 6, intervalMaxHours: 8, maxUnitsPer24h: 4, maxMgPer24h: 3000, maxMgIngredient: 'paracetamol', maxDays: 3 }],
  administration: { food: 'either', timeOfDay: 'any', notes: [] },
  contraindications: [],
  warnings: [{ kind: 'alcohol', text: L('Evite álcool.') }],
  confidence: 'high',
  forPerson: [
    { personId: 'p1', usefulness: L('Boa opção.'), doseText: L('1 comprimido (750 mg)'), notes: [] },
    { personId: 'p2', usefulness: L('Boa opção.'), doseText: L('1 comprimido (750 mg)'), notes: [] },
    { personId: 'stranger', usefulness: L('x'), doseText: L('x'), notes: [] },
  ],
};
