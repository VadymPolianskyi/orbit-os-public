// Loads a fresh copy of server.js (new in-memory data, cooldowns, caches)
// against a throwaway DATA_FILE, with the Gemini and Claude network calls
// replaced by the given fakes. AI illustrations land in an image-cache dir
// next to the temp data file. server.js is CommonJS and destructures its
// dependencies at require time, so the fakes are patched onto the freshly
// required module objects *before* server.js itself is required.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-scout-test-'));
  const file = path.join(dir, 'data.json');
  if (data !== undefined) fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

export function loadApp({ dataFile, callGeminiSearch, testGeminiAccess, callClaude, callGeminiJson, generateImage, openai } = {}) {
  process.env.DATA_FILE = dataFile ?? makeTempDataFile();
  clearServerModules();
  const gemini = require('../ai/geminiClient.js');
  if (callGeminiSearch) gemini.callGeminiSearch = callGeminiSearch;
  if (testGeminiAccess) gemini.testGeminiAccess = testGeminiAccess;
  // Curation / reflection (callGeminiJson) and illustrations (generateImage).
  if (callGeminiJson) gemini.callGeminiJson = callGeminiJson;
  if (generateImage) gemini.generateImage = generateImage;
  // OpenAI (through ai-server) is off unless a fake is given: no test may reach a real one.
  const aiServer = require('../ai/aiServer.js');
  aiServer.status = async () => ({ configured: Boolean(openai) });
  aiServer.completeJson = openai ?? (async () => { throw new Error('no OpenAI in tests'); });
  const claude = require('../ai/client.js');
  if (callClaude) claude.callClaude = callClaude;
  const app = require('../server.js');
  return { app, dataFile: process.env.DATA_FILE, gemini, claude };
}

export function readData(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
