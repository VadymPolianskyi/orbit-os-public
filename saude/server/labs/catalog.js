'use strict';
// Analytes we recognise by name, so results from different labs and dates land on the same
// trend line. `match` runs against the lowercased, accent-free name (see normName); the first
// entry that matches wins, so more specific entries come first (VLDL before LDL, etc.).
// `unitless`: a bare number is a valid result (indices like HOMA-IR).

const L = (pt, uk, en) => ({ pt, uk, en });

const CATALOG = [
  // Blood count
  { key: 'rbc', match: /^(eritrocitos|hemacias)\b/, label: L('Hemácias', 'Еритроцити', 'Red blood cells') },
  { key: 'hba1c', match: /hemoglobina glicada|hba1c|a1c\b/, label: L('Hemoglobina glicada (HbA1c)', 'Глікований гемоглобін (HbA1c)', 'HbA1c') },
  { key: 'mch', match: /^(hcm|hemoglobina corpuscular media)\b/, label: L('HCM', 'Середній вміст Hb (MCH)', 'MCH') },
  { key: 'mchc', match: /^(chcm|concentracao (de )?hemoglobina corpuscular media)\b/, label: L('CHCM', 'Середня концентрація Hb (MCHC)', 'MCHC') },
  { key: 'hemoglobin', match: /^hemoglobina\b/, label: L('Hemoglobina', 'Гемоглобін', 'Hemoglobin') },
  { key: 'hematocrit', match: /^hematocrito\b/, label: L('Hematócrito', 'Гематокрит', 'Hematocrit') },
  { key: 'mcv', match: /^(vcm|volume corpuscular medio)\b/, label: L('VCM', 'Середній об’єм еритроцита (MCV)', 'MCV') },
  { key: 'rdw', match: /^rdw\b/, label: L('RDW', 'RDW', 'RDW') },
  { key: 'wbc', match: /^(leucocitos|globulos brancos)\b/, label: L('Leucócitos', 'Лейкоцити', 'White blood cells') },
  { key: 'neutrophils', match: /^(neutrofilos|segmentados)\b/, label: L('Neutrófilos', 'Нейтрофіли', 'Neutrophils') },
  { key: 'eosinophils', match: /^eosinofilos\b/, label: L('Eosinófilos', 'Еозинофіли', 'Eosinophils') },
  { key: 'basophils', match: /^basofilos\b/, label: L('Basófilos', 'Базофіли', 'Basophils') },
  { key: 'lymphocytes', match: /^linfocitos\b/, label: L('Linfócitos', 'Лімфоцити', 'Lymphocytes') },
  { key: 'monocytes', match: /^monocitos\b/, label: L('Monócitos', 'Моноцити', 'Monocytes') },
  { key: 'platelets', match: /^(contagem de plaquetas|plaquetas)\b/, label: L('Plaquetas', 'Тромбоцити', 'Platelets') },
  { key: 'mpv', match: /^(vpm|volume plaquetario medio)\b/, label: L('VPM', 'Середній об’єм тромбоцита (MPV)', 'MPV') },
  { key: 'esr', match: /\bvhs\b|hemossedimentacao/, label: L('VHS', 'ШОЕ', 'ESR') },

  // Iron and vitamins
  { key: 'ferritin', match: /^ferritina\b/, label: L('Ferritina', 'Феритин', 'Ferritin') },
  { key: 'transferrin-saturation', match: /saturacao.*transferrina/, label: L('Saturação de transferrina', 'Насичення трансферину', 'Transferrin saturation') },
  { key: 'transferrin', match: /^transferrina\b/, label: L('Transferrina', 'Трансферин', 'Transferrin') },
  { key: 'tibc', match: /capacidade total de ligacao/, label: L('Capacidade total de ligação do ferro', 'Загальна залізозв’язувальна здатність', 'TIBC') },
  { key: 'iron', match: /^ferro\b/, label: L('Ferro', 'Залізо', 'Iron') },
  { key: 'vitamin-b12', match: /vitamina b ?-?12|cobalamina/, label: L('Vitamina B12', 'Вітамін B12', 'Vitamin B12') },
  { key: 'folate', match: /acido folico|folato/, label: L('Ácido fólico', 'Фолієва кислота', 'Folate') },
  { key: 'vitamin-d', match: /hidroxivitamina d|vitamina d\b/, label: L('Vitamina D (25-OH)', 'Вітамін D (25-OH)', 'Vitamin D (25-OH)') },
  { key: 'zinc', match: /^zinco\b/, label: L('Zinco', 'Цинк', 'Zinc') },
  { key: 'homocysteine', match: /homocisteina/, label: L('Homocisteína', 'Гомоцистеїн', 'Homocysteine') },

  // Kidney
  { key: 'egfr', match: /\begfr\b|filtracao glomerular|tfg\b/, label: L('Filtração glomerular (eGFR)', 'Швидкість клубочкової фільтрації (eGFR)', 'eGFR') },
  { key: 'creatinine', match: /^creatinina\b/, label: L('Creatinina', 'Креатинін', 'Creatinine') },
  { key: 'urea', match: /^ureia\b/, label: L('Ureia', 'Сечовина', 'Urea') },
  { key: 'uric-acid', match: /acido urico/, label: L('Ácido úrico', 'Сечова кислота', 'Uric acid') },

  // Glucose metabolism
  { key: 'eag', match: /glicose media estimada/, label: L('Glicose média estimada', 'Середня розрахункова глюкоза', 'Estimated average glucose') },
  { key: 'glucose', match: /^(glicose|glicemia)\b/, label: L('Glicose (jejum)', 'Глюкоза (натще)', 'Fasting glucose') },
  { key: 'homa-ir', match: /homa ?-?ir\b/, label: L('HOMA-IR', 'HOMA-IR', 'HOMA-IR'), unitless: true },
  { key: 'insulin', match: /^insulina\b/, label: L('Insulina', 'Інсулін', 'Insulin') },

  // Lipids
  { key: 'cholesterol-total', match: /^colesterol total\b/, label: L('Colesterol total', 'Загальний холестерин', 'Total cholesterol') },
  { key: 'non-hdl', match: /nao ?-?hdl/, label: L('Colesterol não-HDL', 'Не-ЛПВЩ холестерин', 'Non-HDL cholesterol') },
  { key: 'vldl', match: /vldl/, label: L('VLDL', 'ЛПДНЩ (VLDL)', 'VLDL') },
  { key: 'hdl', match: /\bhdl\b/, label: L('HDL', 'ЛПВЩ (HDL)', 'HDL cholesterol') },
  { key: 'ldl', match: /\bldl\b/, label: L('LDL', 'ЛПНЩ (LDL)', 'LDL cholesterol') },
  { key: 'triglycerides', match: /triglicer/, label: L('Triglicerídeos', 'Тригліцериди', 'Triglycerides') },

  // Liver
  { key: 'ast', match: /\btgo\b|aspartato amino ?transferase|\bast\b/, label: L('TGO (AST)', 'АСТ', 'AST') },
  { key: 'alt', match: /\btgp\b|alanina amino ?transferase|\balt\b/, label: L('TGP (ALT)', 'АЛТ', 'ALT') },
  { key: 'ggt', match: /gama ?-?gt|gama ?-?glutamil|\bggt\b/, label: L('Gama-GT', 'ГГТ', 'GGT') },
  { key: 'alp', match: /fosfatase alcalina/, label: L('Fosfatase alcalina', 'Лужна фосфатаза', 'Alkaline phosphatase') },
  { key: 'bilirubin-direct', match: /bilirrubina direta/, label: L('Bilirrubina direta', 'Прямий білірубін', 'Direct bilirubin') },
  { key: 'bilirubin-indirect', match: /bilirrubina indireta/, label: L('Bilirrubina indireta', 'Непрямий білірубін', 'Indirect bilirubin') },
  { key: 'bilirubin-total', match: /bilirrubina total/, label: L('Bilirrubina total', 'Загальний білірубін', 'Total bilirubin') },
  { key: 'albumin', match: /^albumina\b/, label: L('Albumina', 'Альбумін', 'Albumin') },
  { key: 'protein-total', match: /proteinas totais/, label: L('Proteínas totais', 'Загальний білок', 'Total protein') },

  // Thyroid
  { key: 'tsh', match: /\btsh\b|tireoestimulante/, label: L('TSH', 'ТТГ', 'TSH') },
  { key: 'free-t4', match: /t4 livre|tiroxina livre/, label: L('T4 livre', 'Вільний T4', 'Free T4') },
  { key: 'free-t3', match: /t3 livre|triiodotironina livre/, label: L('T3 livre', 'Вільний T3', 'Free T3') },
  { key: 'anti-tpo', match: /anti ?-?tpo|anti ?-?peroxidase/, label: L('Anti-TPO', 'Анти-ТПО', 'Anti-TPO') },

  // Hormones
  { key: 'prolactin', match: /^prolactina\b/, label: L('Prolactina', 'Пролактин', 'Prolactin') },
  { key: 'estradiol', match: /^estradiol\b/, label: L('Estradiol', 'Естрадіол', 'Estradiol') },
  { key: 'lh', match: /luteinizante|^lh\b/, label: L('LH', 'ЛГ', 'LH') },
  { key: 'fsh', match: /foliculo ?-?estimulante|^fsh\b/, label: L('FSH', 'ФСГ', 'FSH') },
  { key: 'shbg', match: /\bshbg\b|globulina transportadora/, label: L('SHBG', 'ГЗСГ (SHBG)', 'SHBG') },
  { key: 'cortisol', match: /^cortisol\b/, label: L('Cortisol', 'Кортизол', 'Cortisol') },
  { key: 'testosterone-free', match: /testosterona livre/, label: L('Testosterona livre', 'Вільний тестостерон', 'Free testosterone') },
  { key: 'testosterone-total', match: /^testosterona( total)?\b/, label: L('Testosterona total', 'Загальний тестостерон', 'Total testosterone') },
  { key: 'dhea-s', match: /dhea/, label: L('DHEA-S', 'ДГЕА-С', 'DHEA-S') },
  { key: 'progesterone', match: /^progesterona\b/, label: L('Progesterona', 'Прогестерон', 'Progesterone') },
  { key: 'igf-1', match: /\bigf ?-?1\b|somatomedina/, label: L('IGF-1', 'IGF-1', 'IGF-1') },
  { key: 'psa-free', match: /psa livre/, label: L('PSA livre', 'Вільний ПСА', 'Free PSA') },
  { key: 'psa-total', match: /\bpsa\b|antigeno prostatico/, label: L('PSA total', 'Загальний ПСА', 'Total PSA') },

  // Inflammation, electrolytes, muscle
  { key: 'crp', match: /proteina c reativa|^pcr\b/, label: L('Proteína C reativa', 'С-реактивний білок', 'C-reactive protein') },
  { key: 'sodium', match: /^sodio\b/, label: L('Sódio', 'Натрій', 'Sodium') },
  { key: 'potassium', match: /^potassio\b/, label: L('Potássio', 'Калій', 'Potassium') },
  { key: 'calcium-ionized', match: /calcio ionico|calcio ionizado/, label: L('Cálcio iônico', 'Іонізований кальцій', 'Ionized calcium') },
  { key: 'calcium', match: /^calcio\b/, label: L('Cálcio', 'Кальцій', 'Calcium') },
  { key: 'magnesium', match: /^magnesio\b/, label: L('Magnésio', 'Магній', 'Magnesium') },
  { key: 'phosphorus', match: /^fosforo\b/, label: L('Fósforo', 'Фосфор', 'Phosphorus') },
  { key: 'ck', match: /creatinofosfoquinase|creatina quinase|\bcpk\b|^ck\b/, label: L('CK (CPK)', 'КФК', 'Creatine kinase') },
];

/** Lowercase, no accents, single spaces, no leading '*' — the form `match` patterns expect. */
function normName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^[*\s]+/, '')
    .replace(/[^a-z0-9()\-+/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slug(s) {
  return normName(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** The catalog entry for a result name, or null. */
function lookup(name) {
  const n = normName(name);
  if (!n) return null;
  return CATALOG.find((a) => a.match.test(n)) || null;
}

/**
 * A stable key + label for any result name. Unknown tests keep their own name, under a key
 * that stays the same between reports of the same lab.
 */
function identify(name) {
  const hit = lookup(name);
  if (hit) return { key: hit.key, label: hit.label, known: true, unitless: Boolean(hit.unitless) };
  const clean = String(name).replace(/^[*\s]+/, '').replace(/\s+/g, ' ').trim();
  return { key: `x-${slug(clean)}`, label: L(clean, clean, clean), known: false, unitless: false };
}

module.exports = { CATALOG, lookup, identify, normName, slug };
