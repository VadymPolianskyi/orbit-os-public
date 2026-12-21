// Gemini responseSchema definitions (OpenAPI subset) and the normalisers that
// turn whatever came back into the exact shapes the app stores. The normalisers
// are the real contract: even with a schema, model output is checked field by
// field, and the call fails rather than saving something half-formed.

const LANGS = ['pt', 'uk', 'en'];

const L = {
  type: 'OBJECT',
  properties: { pt: { type: 'STRING' }, uk: { type: 'STRING' }, en: { type: 'STRING' } },
  required: ['pt', 'uk', 'en'],
};
const num = { type: 'NUMBER', nullable: true };
const str = { type: 'STRING', nullable: true };

const FORMS = ['tablet', 'capsule', 'effervescent', 'syrup', 'drops', 'oral-solution', 'sachet', 'cream', 'ointment', 'gel', 'spray', 'nasal-spray', 'eye-drops', 'ear-drops', 'suppository', 'lozenge', 'patch', 'inhaler', 'other'];
const UNITS = ['mg', 'mcg', 'g', 'ml', 'IU', '%'];
const WARNING_KINDS = ['alcohol', 'driving', 'drowsiness', 'pregnancy', 'breastfeeding', 'stomach', 'liver', 'kidney', 'children', 'other'];
const DOC_TYPES = ['lab', 'imaging', 'prescription', 'report', 'vaccine', 'other'];

function medicineSchema(symptomIds) {
  const rule = {
    type: 'OBJECT',
    properties: {
      symptomId: { type: 'STRING', nullable: true, enum: symptomIds },
      population: { type: 'STRING', enum: ['adult', 'child', 'elderly'] },
      minAgeYears: num,
      maxAgeYears: num,
      minWeightKg: num,
      maxWeightKg: num,
      fixedUnits: num,
      mgPerKg: num,
      mgPerKgIngredient: str,
      maxSingleMg: num,
      intervalMinHours: { type: 'NUMBER' },
      intervalMaxHours: num,
      maxUnitsPer24h: num,
      maxMgPer24h: num,
      maxMgIngredient: str,
      maxDays: num,
      note: { ...L, nullable: true },
    },
    required: ['population', 'intervalMinHours'],
  };
  return {
    type: 'OBJECT',
    properties: {
      identified: { type: 'BOOLEAN' },
      failureReason: str,
      displayName: L,
      summary: L,
      ingredients: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            inn: { type: 'STRING' },
            name: L,
            amount: { type: 'NUMBER' },
            unit: { type: 'STRING', enum: UNITS },
            per: { type: 'STRING', enum: ['unit', 'ml', 'g'] },
          },
          required: ['inn', 'name', 'amount', 'unit', 'per'],
        },
      },
      atcCode: str,
      drugClass: L,
      prescription: { type: 'STRING', enum: ['otc', 'rx', 'controlled'] },
      form: { type: 'STRING', enum: FORMS },
      unitLabel: L,
      scored: { type: 'BOOLEAN' },
      indications: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            symptomId: { type: 'STRING', enum: symptomIds },
            role: { type: 'STRING', enum: ['primary', 'secondary', 'adjunct'] },
            howItHelps: L,
          },
          required: ['symptomId', 'role', 'howItHelps'],
        },
      },
      dosing: { type: 'ARRAY', items: rule },
      administration: {
        type: 'OBJECT',
        properties: {
          food: { type: 'STRING', enum: ['with', 'without', 'either'] },
          timeOfDay: { type: 'STRING', enum: ['morning', 'evening', 'bedtime', 'any'] },
          notes: { type: 'ARRAY', items: L },
        },
        required: ['food', 'timeOfDay', 'notes'],
      },
      onsetMinutes: num,
      durationHours: num,
      contraindications: { type: 'ARRAY', items: L },
      warnings: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { kind: { type: 'STRING', enum: WARNING_KINDS }, text: L },
          required: ['kind', 'text'],
        },
      },
      shelfLifeAfterOpeningDays: num,
      storage: { ...L, nullable: true },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
      forPerson: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            personId: { type: 'STRING' },
            usefulness: L,
            doseText: L,
            notes: { type: 'ARRAY', items: L },
          },
          required: ['personId', 'usefulness', 'doseText', 'notes'],
        },
      },
    },
    required: ['identified', 'displayName', 'summary', 'ingredients', 'drugClass', 'prescription', 'form', 'unitLabel', 'indications', 'dosing', 'administration', 'contraindications', 'warnings', 'confidence', 'forPerson'],
  };
}

function documentSchema() {
  return {
    type: 'OBJECT',
    properties: {
      type: { type: 'STRING', enum: DOC_TYPES },
      date: str,
      title: { type: 'STRING' },
      provider: str,
      doctor: str,
      summary: L,
      labResults: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            analyteKey: { type: 'STRING' },
            label: L,
            value: { type: 'STRING' },
            numericValue: num,
            unit: str,
            refRange: str,
            refLow: num,
            refHigh: num,
            flag: { type: 'STRING', nullable: true, enum: ['low', 'normal', 'high'] },
          },
          required: ['analyteKey', 'label', 'value'],
        },
      },
      prescribed: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, dose: str, frequency: str, durationDays: num },
          required: ['name'],
        },
      },
    },
    required: ['type', 'title', 'summary', 'labResults', 'prescribed'],
  };
}

// ── normalisers ─────────────────────────────────────────────────────────────

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const optNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
// Gemini writes 0 for "no limit"; a dose or limit of 0 is never meant literally.
const posNum = (v) => {
  const n = optNum(v);
  return n != null && n > 0 ? n : undefined;
};
const optStr = (v) => (isStr(v) ? v.trim() : undefined);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

/** {pt,uk,en} with every language filled — a missing one borrows from the others. */
function loc(v, required = true) {
  if (typeof v === 'string' && v.trim()) return { pt: v.trim(), uk: v.trim(), en: v.trim() };
  if (!v || typeof v !== 'object') {
    if (required) throw new Error('missing localized text');
    return undefined;
  }
  const any = LANGS.map((l) => v[l]).find(isStr);
  if (!any) {
    if (required) throw new Error('empty localized text');
    return undefined;
  }
  return Object.fromEntries(LANGS.map((l) => [l, isStr(v[l]) ? v[l].trim() : any.trim()]));
}
const locList = (arr) => (Array.isArray(arr) ? arr.map((x) => loc(x, false)).filter(Boolean) : []);

function dropUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

function normalizeMedicineInfo(raw, { symptomIds, personIds }) {
  if (!raw || typeof raw !== 'object') throw new Error('empty answer');
  if (raw.identified === false) {
    const reason = optStr(raw.failureReason) || 'Could not identify this medicine.';
    throw Object.assign(new Error(reason), { notIdentified: true });
  }
  const known = new Set(symptomIds);
  const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : [])
    .map((i) => {
      const inn = optStr(i?.inn)?.toLowerCase();
      const amount = optNum(i?.amount);
      if (!inn) return null;
      return dropUndefined({ inn, name: loc(i.name, false) || loc(inn), amount: amount ?? 0, unit: oneOf(i.unit, UNITS, 'mg'), per: oneOf(i.per, ['unit', 'ml', 'g'], 'unit') });
    })
    .filter(Boolean);
  if (ingredients.length === 0) throw new Error('no active ingredients in answer');

  const seenSym = new Set();
  const indications = (Array.isArray(raw.indications) ? raw.indications : [])
    .filter((i) => known.has(i?.symptomId) && !seenSym.has(i.symptomId) && seenSym.add(i.symptomId))
    .map((i) => ({ symptomId: i.symptomId, role: oneOf(i.role, ['primary', 'secondary', 'adjunct'], 'secondary'), howItHelps: loc(i.howItHelps) }));

  const dosing = (Array.isArray(raw.dosing) ? raw.dosing : [])
    .map((r) => {
      const intervalMin = optNum(r?.intervalMinHours);
      if (!intervalMin || intervalMin <= 0) return null;
      return dropUndefined({
        symptomId: known.has(r.symptomId) ? r.symptomId : undefined,
        population: oneOf(r.population, ['adult', 'child', 'elderly'], 'adult'),
        minAgeYears: optNum(r.minAgeYears),
        maxAgeYears: optNum(r.maxAgeYears),
        minWeightKg: optNum(r.minWeightKg),
        maxWeightKg: optNum(r.maxWeightKg),
        fixedUnits: posNum(r.fixedUnits),
        mgPerKg: posNum(r.mgPerKg),
        mgPerKgIngredient: optStr(r.mgPerKgIngredient)?.toLowerCase(),
        maxSingleMg: posNum(r.maxSingleMg),
        intervalMinHours: intervalMin,
        intervalMaxHours: posNum(r.intervalMaxHours),
        maxUnitsPer24h: posNum(r.maxUnitsPer24h),
        maxMgPer24h: posNum(r.maxMgPer24h),
        maxMgIngredient: optStr(r.maxMgIngredient)?.toLowerCase(),
        maxDays: posNum(r.maxDays),
        note: loc(r.note, false),
      });
    })
    .filter(Boolean);

  const personSet = new Set(personIds);
  const forPerson = {};
  for (const p of Array.isArray(raw.forPerson) ? raw.forPerson : []) {
    if (!personSet.has(p?.personId)) continue;
    try {
      forPerson[p.personId] = { usefulness: loc(p.usefulness), doseText: loc(p.doseText), notes: locList(p.notes) };
    } catch {
      // a person entry without text is simply left out
    }
  }

  const adm = raw.administration || {};
  return dropUndefined({
    displayName: loc(raw.displayName),
    summary: loc(raw.summary),
    ingredients,
    atcCode: optStr(raw.atcCode)?.toUpperCase(),
    drugClass: loc(raw.drugClass),
    prescription: oneOf(raw.prescription, ['otc', 'rx', 'controlled'], 'otc'),
    form: oneOf(raw.form, FORMS, 'other'),
    unitLabel: loc(raw.unitLabel),
    scored: raw.scored === true,
    indications,
    dosing,
    administration: {
      food: oneOf(adm.food, ['with', 'without', 'either'], 'either'),
      timeOfDay: oneOf(adm.timeOfDay, ['morning', 'evening', 'bedtime', 'any'], 'any'),
      notes: locList(adm.notes),
    },
    onsetMinutes: optNum(raw.onsetMinutes),
    durationHours: optNum(raw.durationHours),
    contraindications: locList(raw.contraindications),
    warnings: (Array.isArray(raw.warnings) ? raw.warnings : [])
      .map((w) => {
        const text = loc(w?.text, false);
        return text ? { kind: oneOf(w.kind, WARNING_KINDS, 'other'), text } : null;
      })
      .filter(Boolean),
    shelfLifeAfterOpeningDays: optNum(raw.shelfLifeAfterOpeningDays),
    storage: loc(raw.storage, false),
    confidence: oneOf(raw.confidence, ['high', 'medium', 'low'], 'medium'),
    forPerson,
  });
}

function normalizeDocumentInfo(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('empty answer');
  const date = optStr(raw.date);
  return dropUndefined({
    type: oneOf(raw.type, DOC_TYPES, 'other'),
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    title: optStr(raw.title) || 'Documento',
    provider: optStr(raw.provider),
    doctor: optStr(raw.doctor),
    summary: loc(raw.summary),
    labResults: (Array.isArray(raw.labResults) ? raw.labResults : [])
      .map((r) => {
        const key = optStr(r?.analyteKey)?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const value = r?.value == null ? undefined : String(r.value).trim();
        if (!key || !value) return null;
        const numeric = optNum(r.numericValue) ?? optNum(value.replace(',', '.'));
        return dropUndefined({
          analyteKey: key,
          label: loc(r.label, false) || loc(key),
          value: numeric ?? value,
          unit: optStr(r.unit),
          refRange: optStr(r.refRange),
          refLow: optNum(r.refLow),
          refHigh: optNum(r.refHigh),
          flag: oneOf(r.flag, ['low', 'normal', 'high'], undefined),
        });
      })
      .filter(Boolean),
    prescribed: (Array.isArray(raw.prescribed) ? raw.prescribed : [])
      .map((p) => (optStr(p?.name) ? dropUndefined({ name: p.name.trim(), dose: optStr(p.dose), frequency: optStr(p.frequency), durationDays: optNum(p.durationDays) }) : null))
      .filter(Boolean),
  });
}

module.exports = { medicineSchema, documentSchema, normalizeMedicineInfo, normalizeDocumentInfo, loc, FORMS, DOC_TYPES };
