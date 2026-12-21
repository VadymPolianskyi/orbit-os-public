// The two AI jobs: classify a medicine (2 calls: identify with Google Search,
// then structure against a schema) and read a medical document (1 call).
//
// Token rules live in worker.js (when these run at all). Here: keep prompts
// small, never search twice, retry only the cheap step.
const gemini = require('./gemini');
const { medicineSchema, documentSchema, normalizeMedicineInfo, normalizeDocumentInfo } = require('./schemas');
const SYMPTOMS = require('../data/symptoms.json');

const SYMPTOM_IDS = SYMPTOMS.symptoms.map((s) => s.id);
const SYMPTOM_LIST = SYMPTOMS.symptoms.map((s) => `${s.id} (${s.label.en})`).join(', ');

function ageOf(birthYear, now = new Date()) {
  return birthYear ? now.getFullYear() - birthYear : undefined;
}

/** Body profiles for the prompt — neutral ids, no names. */
function describePeople(people, now) {
  return people
    .map((p) => {
      const bits = [
        p.gender ? `sex ${p.gender}` : null,
        ageOf(p.birthYear, now) ? `age ${ageOf(p.birthYear, now)}` : null,
        p.weightKg ? `weight ${p.weightKg} kg` : null,
        p.heightCm ? `height ${p.heightCm} cm` : null,
        p.bodyFatPct ? `body fat ${p.bodyFatPct}%` : null,
      ].filter(Boolean);
      return `- ${p.id}: ${bits.length ? bits.join(', ') : 'adult, no body data'}`;
    })
    .join('\n');
}

/** Body data actually sent, stored on the medicine as `infoBasedOn`. */
function bodySnapshots(people) {
  return Object.fromEntries(
    people.map((p) => [p.id, Object.fromEntries(['weightKg', 'weightDate', 'heightCm', 'birthYear', 'gender', 'bodyFatPct'].filter((k) => p[k] != null).map((k) => [k, p[k]]))])
  );
}

function imageParts(photos) {
  return photos.map((p) => ({ inlineData: { mimeType: p.mime, data: p.base64 } }));
}

const IDENTIFY_SYSTEM = `You are a careful pharmacist's assistant in Brazil. You identify a medicine product sold in Brazil
and report the facts from its official leaflet (bula, ANVISA bulário). Use Google Search to find the
official bula or a reliable pharmacy listing. Report only what the leaflet says; never invent a dose.`;

function identifyPrompt(med) {
  return `Medicine as typed by the user: "${med.name}"${med.hintIngredients ? `\nIngredients the user entered: ${med.hintIngredients}` : ''}
${med.photoCount ? `${med.photoCount} photo(s) of the box/leaflet are attached.` : ''}

First line: "IDENTIFIED: yes" or "IDENTIFIED: no — <reason>" (no when you cannot tell which product this is).
Then, as compact plain-text notes (no prose), from the leaflet:
- exact product name, manufacturer, pharmaceutical form, strength
- active ingredients (INN) with amount per unit
- ATC code if known; OTC or prescription (tarja vermelha/preta)
- indications
- adult dosing; child dosing bands by age/weight if the leaflet has them; mg/kg rules; interval; max per 24h; max days without a doctor
- with/without food; time of day; how to take
- onset/duration of effect if stated
- contraindications; warnings (alcohol, driving, drowsiness, pregnancy, breastfeeding, stomach, liver, kidney)
- shelf life after opening if stated; storage`;
}

function structurePrompt(med, facts, people, now) {
  return `Turn these leaflet facts into the JSON schema. All human text in Portuguese (pt, Brazil), Ukrainian (uk) and English (en).

Product typed by user: "${med.name}"
Leaflet facts:
"""
${facts}
"""

Symptom ids you may use (use only these, pick every one the medicine is indicated for; role "primary" = first-line for it):
${SYMPTOM_LIST}

Household body profiles:
${describePeople(people, now)}

Rules:
- dosing: one rule per DISTINCT population/age/weight band in the leaflet (don't repeat the adult rule as "child").
  The app computes doses and safety limits from these NUMBERS, so every number the leaflet states must be in its field,
  never only in "note":
    fixedUnits = units per dose (1 tablet, 2 capsules, 10 ml for liquids, 20 drops) — required unless dosed by weight;
    mgPerKg (+ mgPerKgIngredient, maxSingleMg) only when the leaflet doses by body weight;
    intervalMinHours / intervalMaxHours; maxUnitsPer24h; maxMgPer24h + maxMgIngredient (the INN it limits);
    maxDays (days of use without a doctor; if pain and fever differ, put the smaller one).
  note = only extra advice that has no field. Set symptomId only for a rule that applies to one symptom.
- forPerson: one entry per profile id above. usefulness = 1–2 sentences on how useful this medicine is for that person given their age/sex/size
  (e.g. not suitable, fine, prefer another); doseText = that person's dose per the leaflet, e.g. "1 comprimido (750 mg)". No diagnosis.
- howItHelps: 1 sentence per symptom, plain language.
- Keep every text short. If the facts say IDENTIFIED: no, return identified=false with failureReason.`;
}

async function callWithRetry(fn, { retries = 2, delays = [10000, 30000] } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (!gemini.isTransient(err) || attempt === retries) throw err;
      await module.exports.sleep(delays[attempt] ?? delays[delays.length - 1]);
    }
  }
  throw last;
}

/**
 * Classify one medicine. `photos` = [{mime, base64}]. `onUsage(step, usage, ok)` records tokens.
 * Returns { info, sources, model, infoBasedOn }. Throws on failure (err.notIdentified when unknown).
 */
async function classifyMedicine({ apiKey, med, photos = [], people, now = new Date(), onUsage = () => {} }) {
  // 1. identify — grounded with Google Search
  const identifyBody = {
    systemInstruction: { parts: [{ text: IDENTIFY_SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: identifyPrompt({ ...med, photoCount: photos.length }) }, ...imageParts(photos)] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
  };
  let identified;
  try {
    identified = await callWithRetry(() => gemini.generateContent(apiKey, identifyBody, { timeoutMs: 150000 }));
    onUsage('identify', gemini.usageOf(identified), true);
  } catch (err) {
    onUsage('identify', { inputTokens: 0, outputTokens: 0 }, false);
    throw err;
  }
  const facts = gemini.responseText(identified).trim();
  const sources = gemini.groundingSources(identified);
  if (!facts) throw new Error('Gemini returned no text for the identify step');
  const firstLine = facts.split('\n')[0];
  if (/IDENTIFIED:\s*no/i.test(firstLine)) {
    throw Object.assign(new Error(firstLine.replace(/^IDENTIFIED:\s*no\s*[—-]?\s*/i, '') || 'Could not identify this medicine.'), { notIdentified: true });
  }

  // 2. structure — no tools, forced JSON schema. One retry of this step only
  //    (facts are reused, Google is not searched again). If the schema itself is
  //    rejected (400), fall back to plain JSON mode and the normaliser.
  const personIds = people.map((p) => p.id);
  const prompt = structurePrompt(med, facts, people, now);
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    const useSchema = !(lastErr && lastErr.status === 400);
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 16384,
        responseMimeType: 'application/json',
        ...(useSchema ? { responseSchema: medicineSchema(SYMPTOM_IDS) } : {}),
      },
    };
    let recorded = false;
    try {
      const res = await callWithRetry(() => gemini.generateContent(apiKey, body, { timeoutMs: 120000 }));
      onUsage('structure', gemini.usageOf(res), true);
      recorded = true;
      const info = normalizeMedicineInfo(gemini.parseJson(gemini.responseText(res)), { symptomIds: SYMPTOM_IDS, personIds });
      return { info, sources, model: gemini.MODEL, infoBasedOn: bodySnapshots(people) };
    } catch (err) {
      if (err.notIdentified) throw err;
      if (!recorded) onUsage('structure', { inputTokens: 0, outputTokens: 0 }, false);
      lastErr = err;
    }
  }
  throw lastErr;
}

const DOCUMENT_SYSTEM = `You read Brazilian medical documents (exam results, imaging reports, prescriptions, consultation notes,
certificates, vaccination cards) and extract their content faithfully. You never diagnose; flags come only
from the reference range printed on the document.`;

function documentPrompt() {
  return `Extract this medical document into the JSON schema.
- type: lab | imaging | prescription | report | vaccine | other
- date: the exam/collection/visit date as YYYY-MM-DD (not the print date), or null
- title: short, in Portuguese, e.g. "Hemograma completo" or "Receita — Amoxicilina"
- summary: 1–3 sentences in pt, uk and en of what the document says; for labs mention how many values are outside the printed range
- labResults (labs only): every result. analyteKey = stable lowercase English slug (e.g. "ldl-cholesterol", "hemoglobin", "vitamin-d-25oh", "tsh", "glucose-fasting");
  value as printed; numericValue when numeric; unit; refRange as printed; refLow/refHigh when numeric; flag low/normal/high only from the printed range, else null
- prescribed (prescriptions only): each medicine with dose, frequency, durationDays`;
}

async function readDocument({ apiKey, files, onUsage = () => {} }) {
  const body = {
    systemInstruction: { parts: [{ text: DOCUMENT_SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: documentPrompt() }, ...files.map((f) => ({ inlineData: { mimeType: f.mime, data: f.base64 } }))] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 16384, responseMimeType: 'application/json', responseSchema: documentSchema() },
  };
  try {
    const res = await callWithRetry(() => gemini.generateContent(apiKey, body, { timeoutMs: 180000 }));
    onUsage('read-document', gemini.usageOf(res), true);
    return { info: normalizeDocumentInfo(gemini.parseJson(gemini.responseText(res))), model: gemini.MODEL };
  } catch (err) {
    onUsage('read-document', { inputTokens: 0, outputTokens: 0 }, false);
    throw err;
  }
}

module.exports = {
  classifyMedicine,
  readDocument,
  describePeople,
  bodySnapshots,
  SYMPTOM_IDS,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};
