'use strict';
// Code-first reading of a lab PDF: no tokens spent. Returns null when the file isn't a lab
// report this code can read (scans, imaging reports, prescriptions…); the caller then decides
// whether to ask Gemini.

const { pdfLines } = require('./pdfText');
const { parseLabReport } = require('./parseReport');
const { normName } = require('./catalog');

const MODEL = 'code:lab-pdf';
const MIN_RESULTS = 3;

function summaryOf(results) {
  const n = results.length;
  const out = results.filter((r) => r.flag === 'high' || r.flag === 'low');
  const names = (lang) => out.slice(0, 6).map((r) => `${r.label[lang]} ${r.flag === 'high' ? '↑' : '↓'}`).join(', ') + (out.length > 6 ? '…' : '');
  if (out.length === 0) {
    return {
      pt: `${n} resultados, todos dentro da referência.`,
      uk: `${n} показників, усі в межах норми.`,
      en: `${n} results, all within the reference range.`,
    };
  }
  return {
    pt: `${n} resultados, ${out.length} fora da referência: ${names('pt')}.`,
    uk: `${n} показників, ${out.length} поза нормою: ${names('uk')}.`,
    en: `${n} results, ${out.length} outside the reference range: ${names('en')}.`,
  };
}

/** The person a report belongs to, by first name (accents and case ignored). */
function matchPerson(patientName, people) {
  const first = normName(patientName).split(' ')[0];
  if (!first) return undefined;
  const hits = people.filter((p) => normName(p.name).split(' ')[0] === first);
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * @param {{mime: string, buffer: Buffer}[]} files
 * @returns {Promise<null | {meta, ai, patient}>}
 */
async function readLabFiles(files, { now = new Date() } = {}) {
  for (const f of files) {
    if (f.mime !== 'application/pdf') continue;
    let report;
    try {
      report = parseLabReport(await pdfLines(f.buffer));
    } catch {
      continue; // damaged or encrypted PDF: let the caller fall back
    }
    if (!report || report.results.length < MIN_RESULTS) continue;
    return {
      meta: {
        type: 'lab',
        date: report.date,
        title: 'Exames laboratoriais',
        provider: report.provider,
        doctor: report.doctor,
      },
      ai: { summary: summaryOf(report.results), labResults: report.results, prescribed: [], model: MODEL, readAt: now.toISOString() },
      patient: report.patient,
    };
  }
  return null;
}

/** Writes a code reading onto a document, keeping fields the user typed. */
function applyReading(doc, reading) {
  doc.ai = reading.ai;
  const edited = new Set(doc.userEdited || []);
  for (const [k, v] of Object.entries(reading.meta)) if (!edited.has(k) && v != null) doc[k] = v;
  delete doc.aiState;
  delete doc.aiQueuedAt;
  delete doc.aiError;
}

/** Birth year and sex from the report, only where the person has none. */
function profileGaps(person, patient) {
  const patch = {};
  if (person.birthYear == null && patient?.birthDate) patch.birthYear = Number(patient.birthDate.slice(0, 4));
  if (person.gender == null && patient?.sex) patch.gender = patient.sex;
  return patch;
}

module.exports = { readLabFiles, applyReading, matchPerson, profileGaps, summaryOf, MODEL };
