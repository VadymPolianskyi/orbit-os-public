'use strict';
// Reads a Brazilian lab report ("laudo") from its text lines, without AI:
// collection date, patient, requesting doctor, lab, and every result with its unit,
// reference range and flag. Built on DASA / Santa Luzia reports; the rules are generic
// (name → number → unit → range), so other labs with a text layer mostly work too.
// Anything it can't read well enough returns null, and the caller falls back to Gemini.

const { identify, normName } = require('./catalog');

const NUM = String.raw`(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)`;
const UNITS = [
  'mL/min/1,73m²', 'mL/min/1.73m²', 'mL/min/1,73 m²', '10^6/µL', '10^3/µL', '10^6/mm³', '10^3/mm³', 'milhões/mm³', 'mil/mm³',
  'µUI/mL', 'µUl/mL', 'uUI/mL', 'µIU/mL', 'mUI/mL', 'mUI/L', 'UI/mL', 'UI/L', 'U/mL', 'U/L',
  'mg/dL', 'g/dL', 'ng/mL', 'ng/dL', 'pg/mL', 'µg/dL', 'mcg/dL', 'µg/L', 'µg/mL', 'nmol/L', 'pmol/L', 'mmol/L', 'µmol/L', 'mEq/L', 'mg/L', 'g/L',
  'mm/h', '/mm³', '/µL', 'fL', 'pg', '%',
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT = `(?:${[...UNITS].sort((a, b) => b.length - a.length).map(esc).join('|')})`;
const PREFIX = String.raw`(?:superior a|inferior a|maior que|menor que|acima de|abaixo de|[<>≤≥])\s*`;

// A value, optionally qualified ("Superior a 90"), optionally followed by a unit.
const VALUE_RE = new RegExp(String.raw`(?:^|\s)(${PREFIX})?(${NUM})(?:\s+(${UNIT})|(%))?(?=\s|$)`, 'gi');
// Leukocyte differential row: name, %, absolute, % range, absolute range.
const DIFF_RE = new RegExp(String.raw`^(.+?)\s+(${NUM})\s+(${NUM})\s+(${NUM}(?:\s+a\s+${NUM})?)\s*%\s+(${NUM}\s+a\s+${NUM})\s*/µL$`, 'i');

const JUNK_START = /^(assinado|alteracao|nota|notas|referencia|referencias|fontes|historico|data|resultado|tabela|responsavel|exame resultado|sob a|laboratorio|pg \d|locais|material|metodo|valores de referencia|cpf|solicitante|telefone|obs|interpretacao|conforme|exame executado)/;

function parseNumber(s) {
  const n = Number(String(s).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/** A line (or name) that is clearly not a test name. */
function isJunkName(s) {
  return !/[a-z]{2}/.test(normName(s)) || /^[a-zà-ú]/.test(s) || isJunkLine(s); // sentences in notes start lowercase
}

/** Lines that are never part of a test name: headers, notes, signatures, hashes, ids. */
function isJunkLine(s) {
  const n = normName(s);
  return (
    !n ||
    (!/[A-Za-z]/.test(s) && !/^[\w-]{1,2}\)$/.test(s)) || // "1)" ends a wrapped name; page numbers and codes don't
    s.includes(':') ||
    JUNK_START.test(n) ||
    /[0-9a-f]{24,}/i.test(s) ||
    /\d{4}\.\d{4}/.test(s) ||
    /\.\s/.test(s) ||
    /\.$/.test(s) ||
    s.length > 70
  );
}

/** A line that can be part of a test name written over several lines. */
function isNameFragment(s) {
  return !isJunkLine(s) && s.length <= 45 && !/^\(?(material|metodo)/.test(normName(s)) && !new RegExp(String.raw`(^|\s)(${NUM})\s+${UNIT}(\s|$)`).test(s);
}

/** The value part of a line: the first number followed by a unit (or a unitless index). */
function splitValue(line) {
  VALUE_RE.lastIndex = 0;
  let m;
  let unitless = null;
  while ((m = VALUE_RE.exec(line))) {
    const start = m.index + (m[0].startsWith(' ') ? 1 : 0);
    const hit = { name: line.slice(0, start).trim(), prefix: m[1]?.trim(), raw: m[2], unit: m[3] || m[4], rest: line.slice(VALUE_RE.lastIndex).trim() };
    if (hit.unit) return hit;
    unitless ??= hit;
  }
  return unitless && unitless.name && identify(unitless.name).unitless ? unitless : null;
}

// ---- reference ranges --------------------------------------------------------------------

/** "13,0 a 17,0" / "Inferior a 190" / "Superior ou igual a 19" / "Até 129" → bounds. */
function parseBounds(text) {
  const t = normName(text);
  const raw = String(text);
  const between = raw.match(new RegExp(String.raw`(${NUM})\s*(?:a|-|até)\s*(${NUM})`, 'i'));
  if (between && !/^\s*(inferior|superior|menor|maior|ate)\b/.test(t)) return { low: parseNumber(between[1]), high: parseNumber(between[2]) };
  const below = raw.match(new RegExp(String.raw`(?:inferior|menor)\s+(ou igual\s+)?(?:a|que)\s+(${NUM})|(?:^|\s)(<=?|≤)\s*(${NUM})|\baté\s+(${NUM})`, 'i'));
  if (below) {
    return { high: parseNumber(below[2] ?? below[4] ?? below[5]) };
  }
  const above = raw.match(new RegExp(String.raw`(?:superior|maior)\s+(ou igual\s+)?(?:a|que)\s+(${NUM})|(?:^|\s)(>=?|≥)\s*(${NUM})|\bigual ou superior a\s+(${NUM})`, 'i'));
  if (above) {
    return { low: parseNumber(above[2] ?? above[4] ?? above[5]) };
  }
  return null;
}

/** "25 a 29 anos" / "Superior a 18 anos" / "abaixo de 60 anos" / "0 a 11 meses" → [min, max] age in years. */
function parseAge(label) {
  const n = normName(label);
  let m = n.match(/(\d+)\s*(anos?|meses)?\s*a\s*(\d+)\s*(anos?|meses)/);
  if (m) {
    const unit = m[4].startsWith('mes') ? 1 / 12 : 1;
    const unitFrom = (m[2] || m[4]).startsWith('mes') ? 1 / 12 : 1;
    return [Number(m[1]) * unitFrom, (Number(m[3]) + 1) * unit - 1e-9];
  }
  if ((m = n.match(/(?:superior|maior) ou igual a (\d+) anos|(\d+) anos ou mais/))) return [Number(m[1] ?? m[2]), Infinity];
  if ((m = n.match(/(?:superior|maior) a (\d+) anos|acima de (\d+) anos/))) return [Number(m[1] ?? m[2]) + 1, Infinity];
  if ((m = n.match(/(?:inferior|menor) a (\d+) anos|abaixo de (\d+) anos/))) return [0, Number(m[1] ?? m[2]) - 1e-9];
  return null;
}

const PREFERRED = /^(normal|com jejum|adultos?|desejavel|otimo|referencia|matutino|homens?|mulheres?|masculino|feminino)\b/;
const AVOID = /(sem jejum|indeterminado|deficiente|risco|limitrofe|alto|elevado|diabetes|pre-?diabetes|insuficiencia|intermediario|muito alto)/;

/**
 * Chooses the reference range for one result from the text after the value and the lines
 * up to the next result. Age/sex-specific rows are matched against the patient.
 */
function pickReference(rest, following, patient) {
  const candidates = [];
  let sexContext = null;
  const add = (text) => {
    const i = text.lastIndexOf(':');
    const label = i >= 0 ? text.slice(0, i) : '';
    const range = i >= 0 ? text.slice(i + 1) : text;
    const bounds = parseBounds(range);
    if (!bounds) return;
    candidates.push({ text: text.trim(), label: normName(label), bounds, age: label ? parseAge(label) : null, sex: sexContext });
  };
  const restIsTable = !rest || /vide|abaixo/i.test(rest) || rest.includes(':');
  if (rest && !/vide/i.test(rest)) add(rest);
  if (restIsTable) {
    for (const line of following) {
      const n = normName(line);
      if (/^assinado/.test(n)) break;
      if (/^(masculino e feminino|ambos os sexos)$/.test(n)) sexContext = null;
      else if (/^(masculino|homens?)$/.test(n)) sexContext = 'male';
      else if (/^(feminino|mulheres?)$/.test(n)) sexContext = 'female';
      else if (line.includes(':')) add(line);
    }
  }
  if (candidates.length === 0) return null;
  const age = patient?.age;
  let pool = candidates.filter((c) => !c.sex || !patient?.sex || c.sex === patient.sex);
  if (pool.some((c) => c.age)) {
    const byAge = pool.filter((c) => c.age && (age == null ? c.age[1] === Infinity || c.age[0] >= 18 : age >= c.age[0] && age <= c.age[1]));
    pool = byAge.length ? byAge : pool.filter((c) => !c.age);
  }
  if (pool.length === 0) return null;
  const pick = pool.find((c) => PREFERRED.test(c.label)) || pool.find((c) => !AVOID.test(c.label)) || pool[0];
  return dropUndefined({ refRange: pick.text.replace(/\s+/g, ' '), refLow: pick.bounds.low, refHigh: pick.bounds.high });
}

function flagOf(value, ref, prefix) {
  if (!ref || value == null) return undefined;
  // Bounds are inclusive: labs print "Superior a 40" for HDL and still treat 40 as fine.
  const { refLow: low, refHigh: high } = ref;
  if (low == null && high == null) return undefined;
  if (prefix) {
    const p = normName(prefix);
    if (/^(superior|maior|acima)/.test(p) || /^[>≥]/.test(prefix)) return low != null && value >= low ? 'normal' : undefined;
    if (/^(inferior|menor|abaixo)/.test(p) || /^[<≤]/.test(prefix)) return high != null && value <= high ? 'normal' : undefined;
  }
  if (high != null && value > high) return 'high';
  if (low != null && value < low) return 'low';
  return 'normal';
}

// ---- header ------------------------------------------------------------------------------

const toIso = (dmy) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};

const LABS = [
  [/santa luzia|sluzia/i, 'Santa Luzia'], [/fleury/i, 'Fleury'], [/hermes pardini/i, 'Hermes Pardini'], [/\bsabin\b/i, 'Sabin'],
  [/delboni/i, 'Delboni Auriemo'], [/lavoisier/i, 'Lavoisier'], [/a\+ medicina/i, 'a+ Medicina Diagnóstica'], [/sergio franco/i, 'Sergio Franco'],
  [/bronstein/i, 'Bronstein'], [/lab ?rede/i, 'LabRede'], [/unimed/i, 'Unimed'], [/\bcdb\b/i, 'CDB'], [/\bdasa\b/i, 'DASA'],
];

function parseHeader(lines) {
  const text = lines.join('\n');
  const date =
    toIso(text.match(/Data de Coleta(?:\/Recebimento)?\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]) ||
    toIso(text.match(/(?:Data da coleta|Coletado em|Data do exame|Coleta)\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  const birthDate = toIso(text.match(/\b(?:DN|Data de Nascimento|Nascimento|Dt\.? ?Nasc\.?)\s*:\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  const sexRaw = text.match(/\bSexo\s*:\s*(Masculino|Feminino|M|F)\b/i)?.[1];
  const sex = sexRaw ? (/^m/i.test(sexRaw) ? 'male' : 'female') : undefined;
  let name = text.match(/Paciente\s*:\s*([^\n]+?)(?:\s{2,}|\s+(?:DN|Data|Sexo|Idade)\b|$)/im)?.[1];
  if (!name) {
    const line = lines.find((l) => /\bDN\s*:/.test(l));
    if (line) name = line.slice(0, line.search(/\bDN\s*:/)).trim();
  }
  const doctorRaw =
    text.match(/Solicitante\s*:?\s+([^\n]+?)(?:\s+Telefone\b.*)?$/im)?.[1] || text.match(/M[ée]dico(?:\(a\))?(?: solicitante)?\s*:\s*([^\n]+)/im)?.[1];
  const doctor = doctorRaw?.replace(/^(Dra?\.?|Dr\(a\)\.?)\s+/i, '').replace(/\s+CRM.*$/i, '').trim() || undefined;
  const provider = LABS.find(([re]) => re.test(text))?.[1];
  return { date, patient: { name: name || undefined, birthDate, sex }, doctor, provider };
}

function ageAt(birthDate, onDate) {
  if (!birthDate) return undefined;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = (onDate || new Date().toISOString().slice(0, 10)).split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

// ---- results -----------------------------------------------------------------------------

function findResults(lines) {
  const found = []; // { index, name, prefix, raw, unit, rest, diff? }
  const used = new Set();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const diff = DIFF_RE.exec(line);
    if (diff && !isJunkName(diff[1])) {
      found.push({ index: i, name: diff[1], diff: { pct: diff[2], abs: diff[3], pctRange: diff[4], absRange: diff[5] } });
      used.add(i);
      continue;
    }
    const v = splitValue(line);
    if (!v) continue;
    let name = v.name;
    if (!name) {
      const parts = [];
      for (let j = i - 1; j >= 0 && j >= i - 5 && !used.has(j) && isNameFragment(lines[j]); j--) parts.unshift(lines[j]);
      name = parts.join(' ');
    }
    if (!name || isJunkName(name)) continue;
    found.push({ index: i, ...v, name });
    used.add(i);
  }
  return found;
}

function parseResults(lines, patient) {
  const found = findResults(lines);
  const results = [];
  const seen = new Set();
  const push = (r) => {
    if (seen.has(r.analyteKey)) return; // first occurrence wins (later ones are notes and history)
    seen.add(r.analyteKey);
    results.push(r);
  };
  found.forEach((f, k) => {
    const id = identify(f.name);
    const following = lines.slice(f.index + 1, k + 1 < found.length ? found[k + 1].index : f.index + 40);
    if (f.diff) {
      const abs = parseNumber(f.diff.abs);
      const absRef = pickReference(`${f.diff.absRange} /µL`, [], patient);
      push(dropUndefined({ analyteKey: id.key, label: id.label, value: abs, unit: '/µL', ...absRef, flag: flagOf(abs, absRef) }));
      if (id.key !== 'wbc') {
        const pct = parseNumber(f.diff.pct);
        const pctRef = pickReference(`${f.diff.pctRange} %`, [], patient);
        const label = Object.fromEntries(Object.entries(id.label).map(([l, s]) => [l, `${s} (%)`]));
        push(dropUndefined({ analyteKey: `${id.key}-pct`, label, value: pct, unit: '%', ...pctRef, flag: flagOf(pct, pctRef) }));
      }
      return;
    }
    const num = parseNumber(f.raw);
    if (num == null) return;
    const ref = pickReference(f.rest, following, patient);
    const value = f.prefix ? `${/^(>|≥|superior|maior|acima)/i.test(f.prefix) ? '>' : '<'} ${f.raw}` : num;
    push(dropUndefined({ analyteKey: id.key, label: id.label, value, unit: f.unit, ...ref, flag: flagOf(num, ref, f.prefix) }));
  });
  return results;
}

function dropUndefined(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

/**
 * @param {string[][]} pages text lines per page
 * @returns {null | { date, patient: {name, birthDate, sex, age}, doctor, provider, results: LabResult[] }}
 */
function parseLabReport(pages) {
  const lines = pages.flat();
  if (lines.length < 5) return null;
  const header = parseHeader(lines);
  const patient = { ...header.patient, age: ageAt(header.patient.birthDate, header.date) };
  const results = parseResults(lines, patient);
  if (results.length < 3) return null;
  return { ...header, patient, results };
}

module.exports = { parseLabReport, parseBounds, parseAge, pickReference, flagOf, splitValue, parseHeader, parseNumber, isJunkName };
