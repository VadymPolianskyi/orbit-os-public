// i18n-ignore-file: advice content is LocalizedText (every language on the data, shown with tl())
// Medicine knowledge Saúde applies by code, with no AI: which group a medicine belongs to,
// which groups don't suit which health conditions, and which groups must not be combined.
// Written from the leaflets (bulas) and standard interaction references. Conservative on
// purpose: it says "talk to a doctor or pharmacist" rather than "it's fine".
import type { ConditionId, LocalizedText } from '../types';

const L = (pt: string, en: string, uk: string): LocalizedText => ({ pt, en, uk });

export type DrugClass =
  | 'nsaid' | 'paracetamol' | 'metamizole' | 'opioid' | 'steroid' | 'steroid-local'
  | 'antihistamine-sedating' | 'antihistamine' | 'ppi' | 'antacid' | 'antiemetic-5ht3' | 'prokinetic'
  | 'loop-diuretic' | 'diuretic' | 'iron' | 'azole' | 'probiotic-yeast' | 'anticoagulant' | 'antiplatelet'
  | 'ssri' | 'triptan' | 'sedative' | 'acei-arb' | 'decongestant' | 'levothyroxine' | 'quinolone'
  | 'tetracycline' | 'macrolide' | 'statin' | 'metformin';

/** Words for each group, used in reasons ("dois anti-inflamatórios"). */
export const CLASS_LABEL: Record<DrugClass, LocalizedText> = {
  nsaid: L('anti-inflamatório', 'anti-inflammatory (NSAID)', 'протизапальний (НПЗЗ)'),
  paracetamol: L('paracetamol', 'paracetamol', 'парацетамол'),
  metamizole: L('dipirona', 'metamizole', 'метамізол'),
  opioid: L('opioide', 'opioid', 'опіоїд'),
  steroid: L('corticoide', 'corticosteroid', 'кортикостероїд'),
  'steroid-local': L('corticoide nasal/inalado', 'nasal/inhaled corticosteroid', 'назальний/інгаляційний кортикостероїд'),
  'antihistamine-sedating': L('antialérgico que dá sono', 'sedating antihistamine', 'антигістамінний зі снодійним ефектом'),
  antihistamine: L('antialérgico', 'antihistamine', 'антигістамінний'),
  ppi: L('protetor gástrico', 'stomach acid reducer (PPI)', 'інгібітор протонної помпи'),
  antacid: L('antiácido', 'antacid', 'антацид'),
  'antiemetic-5ht3': L('remédio para enjoo (ondansetrona)', 'anti-nausea (ondansetron)', 'протиблювотний (ондансетрон)'),
  prokinetic: L('remédio para enjoo (metoclopramida/domperidona)', 'anti-nausea (metoclopramide/domperidone)', 'прокінетик'),
  'loop-diuretic': L('diurético de alça', 'loop diuretic', 'петлевий діуретик'),
  diuretic: L('diurético', 'diuretic', 'діуретик'),
  iron: L('ferro', 'iron', 'залізо'),
  azole: L('antifúngico (azol)', 'azole antifungal', 'азольний протигрибковий'),
  'probiotic-yeast': L('probiótico de levedura', 'yeast probiotic', 'дріжджовий пробіотик'),
  anticoagulant: L('anticoagulante', 'blood thinner', 'антикоагулянт'),
  antiplatelet: L('antiagregante', 'antiplatelet', 'антиагрегант'),
  ssri: L('antidepressivo (ISRS/IRSN)', 'antidepressant (SSRI/SNRI)', 'антидепресант (СІЗЗС)'),
  triptan: L('triptano', 'triptan', 'триптан'),
  sedative: L('calmante/remédio para dormir', 'sedative/sleeping pill', 'заспокійливе/снодійне'),
  'acei-arb': L('remédio para pressão (IECA/BRA)', 'blood pressure medicine (ACEi/ARB)', 'від тиску (іАПФ/БРА)'),
  decongestant: L('descongestionante', 'decongestant', 'судинозвужувальний'),
  levothyroxine: L('levotiroxina', 'levothyroxine', 'левотироксин'),
  quinolone: L('antibiótico quinolona', 'quinolone antibiotic', 'антибіотик-хінолон'),
  tetracycline: L('antibiótico tetraciclina', 'tetracycline antibiotic', 'антибіотик-тетрациклін'),
  macrolide: L('antibiótico macrolídeo', 'macrolide antibiotic', 'антибіотик-макролід'),
  statin: L('estatina (colesterol)', 'statin', 'статин'),
  metformin: L('metformina', 'metformin', 'метформін'),
};

/** ATC code prefixes → groups. Longest prefix wins where it matters (checked in order). */
const ATC_CLASSES: [string, DrugClass[]][] = [
  ['N02BA', ['nsaid', 'antiplatelet']], // aspirin
  ['B01AC06', ['nsaid', 'antiplatelet']],
  ['M01AX05', []], // glucosamine is not an NSAID
  ['M01A', ['nsaid']],
  ['N02BE01', ['paracetamol']],
  ['N02BB02', ['metamizole']],
  ['N02A', ['opioid']],
  ['R05DA', ['opioid']],
  ['H02A', ['steroid']],
  ['R01AD', ['steroid-local']],
  ['R03BA', ['steroid-local']],
  ['R01AA', ['decongestant']],
  ['R01BA', ['decongestant']],
  ['A02BC', ['ppi']],
  ['A02A', ['antacid']],
  ['A04AA', ['antiemetic-5ht3']],
  ['A03FA', ['prokinetic']],
  ['C03CA', ['loop-diuretic', 'diuretic']],
  ['C03', ['diuretic']],
  ['B03A', ['iron']],
  ['J02AC', ['azole']],
  ['A07FA02', ['probiotic-yeast']],
  ['B01AA', ['anticoagulant']],
  ['B01AF', ['anticoagulant']],
  ['B01AE', ['anticoagulant']],
  ['B01AB', ['anticoagulant']],
  ['B01AC', ['antiplatelet']],
  ['N06AB', ['ssri']],
  ['N06AX16', ['ssri']],
  ['N06AX21', ['ssri']],
  ['N02CC', ['triptan']],
  ['N05BA', ['sedative']],
  ['N05CD', ['sedative']],
  ['N05CF', ['sedative']],
  ['C09', ['acei-arb']],
  ['H03AA', ['levothyroxine']],
  ['J01MA', ['quinolone']],
  ['J01AA', ['tetracycline']],
  ['J01FA', ['macrolide']],
  ['C10AA', ['statin']],
  ['A10BA02', ['metformin']],
];

/** Ingredient names (English INN and the Portuguese name people type) → groups. */
const INN_CLASSES: Record<string, DrugClass[]> = {
  ibuprofen: ['nsaid'], ibuprofeno: ['nsaid'], naproxen: ['nsaid'], naproxeno: ['nsaid'], diclofenac: ['nsaid'], diclofenaco: ['nsaid'],
  nimesulide: ['nsaid'], nimesulida: ['nsaid'], ketoprofen: ['nsaid'], cetoprofeno: ['nsaid'], meloxicam: ['nsaid'], piroxicam: ['nsaid'],
  'mefenamic acid': ['nsaid'], 'acido mefenamico': ['nsaid'], celecoxib: ['nsaid'], etoricoxib: ['nsaid'], ketorolac: ['nsaid'], cetorolaco: ['nsaid'],
  'acetylsalicylic acid': ['nsaid', 'antiplatelet'], aspirin: ['nsaid', 'antiplatelet'], 'acido acetilsalicilico': ['nsaid', 'antiplatelet'], aas: ['nsaid', 'antiplatelet'],
  paracetamol: ['paracetamol'], acetaminophen: ['paracetamol'],
  metamizole: ['metamizole'], dipyrone: ['metamizole'], dipirona: ['metamizole'],
  tramadol: ['opioid'], codeine: ['opioid'], codeina: ['opioid'], morphine: ['opioid'], morfina: ['opioid'], oxycodone: ['opioid'],
  prednisone: ['steroid'], prednisona: ['steroid'], prednisolone: ['steroid'], prednisolona: ['steroid'], dexamethasone: ['steroid'], dexametasona: ['steroid'],
  betamethasone: ['steroid'], betametasona: ['steroid'], hydrocortisone: ['steroid'], hidrocortisona: ['steroid'], methylprednisolone: ['steroid'],
  'mometasone furoate': ['steroid-local'], mometasone: ['steroid-local'], mometasona: ['steroid-local'], budesonide: ['steroid-local'], budesonida: ['steroid-local'], fluticasone: ['steroid-local'],
  meclozine: ['antihistamine-sedating'], meclizina: ['antihistamine-sedating'], dimenhydrinate: ['antihistamine-sedating'], dimenidrinato: ['antihistamine-sedating'],
  promethazine: ['antihistamine-sedating'], prometazina: ['antihistamine-sedating'], hydroxyzine: ['antihistamine-sedating'], hidroxizina: ['antihistamine-sedating'],
  dexchlorpheniramine: ['antihistamine-sedating'], dexclorfeniramina: ['antihistamine-sedating'], diphenhydramine: ['antihistamine-sedating'], difenidramina: ['antihistamine-sedating'],
  doxylamine: ['antihistamine-sedating'], doxilamina: ['antihistamine-sedating'],
  loratadine: ['antihistamine'], loratadina: ['antihistamine'], desloratadine: ['antihistamine'], desloratadina: ['antihistamine'], cetirizine: ['antihistamine'], cetirizina: ['antihistamine'],
  levocetirizine: ['antihistamine'], fexofenadine: ['antihistamine'], fexofenadina: ['antihistamine'], bilastine: ['antihistamine'], bilastina: ['antihistamine'],
  omeprazole: ['ppi'], omeprazol: ['ppi'], pantoprazole: ['ppi'], pantoprazol: ['ppi'], esomeprazole: ['ppi'], esomeprazol: ['ppi'], lansoprazole: ['ppi'], lansoprazol: ['ppi'],
  ondansetron: ['antiemetic-5ht3'], ondansetrona: ['antiemetic-5ht3'], metoclopramide: ['prokinetic'], metoclopramida: ['prokinetic'], domperidone: ['prokinetic'], domperidona: ['prokinetic'],
  furosemide: ['loop-diuretic', 'diuretic'], furosemida: ['loop-diuretic', 'diuretic'], hydrochlorothiazide: ['diuretic'], hidroclorotiazida: ['diuretic'],
  'ferrous sulfate': ['iron'], 'sulfato ferroso': ['iron'], ferripolimaltose: ['iron'], 'ferric hydroxide polymaltose': ['iron'],
  fluconazole: ['azole'], fluconazol: ['azole'], itraconazole: ['azole'], itraconazol: ['azole'], ketoconazole: ['azole'], cetoconazol: ['azole'],
  'saccharomyces boulardii': ['probiotic-yeast'],
  warfarin: ['anticoagulant'], varfarina: ['anticoagulant'], rivaroxaban: ['anticoagulant'], rivaroxabana: ['anticoagulant'], apixaban: ['anticoagulant'], apixabana: ['anticoagulant'],
  dabigatran: ['anticoagulant'], dabigatrana: ['anticoagulant'], enoxaparin: ['anticoagulant'], enoxaparina: ['anticoagulant'], clopidogrel: ['antiplatelet'],
  sertraline: ['ssri'], sertralina: ['ssri'], escitalopram: ['ssri'], citalopram: ['ssri'], fluoxetine: ['ssri'], fluoxetina: ['ssri'], paroxetine: ['ssri'], paroxetina: ['ssri'],
  venlafaxine: ['ssri'], venlafaxina: ['ssri'], duloxetine: ['ssri'], duloxetina: ['ssri'], desvenlafaxine: ['ssri'], desvenlafaxina: ['ssri'],
  sumatriptan: ['triptan'], sumatriptana: ['triptan'], naratriptan: ['triptan'], naratriptana: ['triptan'], rizatriptan: ['triptan'], rizatriptana: ['triptan'],
  clonazepam: ['sedative'], alprazolam: ['sedative'], diazepam: ['sedative'], lorazepam: ['sedative'], bromazepam: ['sedative'], zolpidem: ['sedative'],
  losartan: ['acei-arb'], losartana: ['acei-arb'], valsartan: ['acei-arb'], valsartana: ['acei-arb'], enalapril: ['acei-arb'], captopril: ['acei-arb'], ramipril: ['acei-arb'],
  olmesartan: ['acei-arb'], olmesartana: ['acei-arb'], telmisartan: ['acei-arb'], telmisartana: ['acei-arb'],
  pseudoephedrine: ['decongestant'], pseudoefedrina: ['decongestant'], phenylephrine: ['decongestant'], fenilefrina: ['decongestant'], oxymetazoline: ['decongestant'],
  oximetazolina: ['decongestant'], naphazoline: ['decongestant'], nafazolina: ['decongestant'],
  levothyroxine: ['levothyroxine'], levotiroxina: ['levothyroxine'],
  ciprofloxacin: ['quinolone'], ciprofloxacino: ['quinolone'], levofloxacin: ['quinolone'], levofloxacino: ['quinolone'],
  doxycycline: ['tetracycline'], doxiciclina: ['tetracycline'], azithromycin: ['macrolide'], azitromicina: ['macrolide'], clarithromycin: ['macrolide'], claritromicina: ['macrolide'],
  atorvastatin: ['statin'], atorvastatina: ['statin'], simvastatin: ['statin'], sinvastatina: ['statin'], rosuvastatin: ['statin'], rosuvastatina: ['statin'],
  metformin: ['metformin'], metformina: ['metformin'],
};

/** Words people use for a whole group in an allergy ("alergia a anti-inflamatório"). */
export const GROUP_WORDS: Record<string, DrugClass> = {
  'anti-inflamatorio': 'nsaid', 'anti-inflamatorios': 'nsaid', antiinflamatorio: 'nsaid', aine: 'nsaid', aines: 'nsaid', nsaid: 'nsaid', nsaids: 'nsaid',
  corticoide: 'steroid', corticoides: 'steroid', opioide: 'opioid', opioides: 'opioid', 'antifungico': 'azole', 'antifungicos': 'azole',
};

/** Lowercase, no accents, single spaces. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function classesOf(atcCode: string | undefined, inns: string[]): Set<DrugClass> {
  const out = new Set<DrugClass>();
  const atc = atcCode?.toUpperCase().replace(/\s/g, '');
  if (atc) {
    const hit = ATC_CLASSES.find(([prefix]) => atc.startsWith(prefix));
    hit?.[1].forEach((c) => out.add(c));
  }
  for (const inn of inns) INN_CLASSES[normalize(inn)]?.forEach((c) => out.add(c));
  return out;
}

export type Level = 'avoid' | 'caution';

export interface ConditionRule {
  classes: DrugClass[];
  condition: ConditionId;
  level: Level;
  why: LocalizedText;
}

export const CONDITION_RULES: ConditionRule[] = [
  { classes: ['nsaid'], condition: 'stomach', level: 'avoid', why: L('Anti-inflamatórios irritam o estômago e podem causar úlcera e sangramento.', 'Anti-inflammatories irritate the stomach and can cause ulcers and bleeding.', 'Протизапальні подразнюють шлунок і можуть спричинити виразку та кровотечу.') },
  { classes: ['nsaid'], condition: 'kidney', level: 'avoid', why: L('Anti-inflamatórios reduzem o fluxo de sangue nos rins.', 'Anti-inflammatories reduce blood flow to the kidneys.', 'Протизапальні зменшують кровотік у нирках.') },
  { classes: ['nsaid'], condition: 'bleeding', level: 'avoid', why: L('Anti-inflamatórios aumentam o risco de sangramento.', 'Anti-inflammatories raise the risk of bleeding.', 'Протизапальні підвищують ризик кровотечі.') },
  { classes: ['nsaid'], condition: 'pregnancy', level: 'avoid', why: L('Anti-inflamatórios não são indicados na gravidez, principalmente no fim.', 'Anti-inflammatories are not advised in pregnancy, especially late.', 'Протизапальні не рекомендовані під час вагітності, особливо наприкінці.') },
  { classes: ['nsaid'], condition: 'hypertension', level: 'caution', why: L('Anti-inflamatórios podem subir a pressão e reduzir o efeito do remédio de pressão.', 'Anti-inflammatories can raise blood pressure and weaken blood-pressure medicines.', 'Протизапальні можуть підвищити тиск і послабити ліки від тиску.') },
  { classes: ['nsaid'], condition: 'heart', level: 'caution', why: L('Anti-inflamatórios aumentam o risco cardiovascular; use o mínimo possível.', 'Anti-inflammatories raise cardiovascular risk; use as little as possible.', 'Протизапальні підвищують серцево-судинний ризик; мінімально.') },
  { classes: ['nsaid'], condition: 'asthma', level: 'caution', why: L('Em algumas pessoas com asma, anti-inflamatórios provocam crise.', 'In some people with asthma, anti-inflammatories trigger an attack.', 'У деяких людей з астмою протизапальні викликають напад.') },
  { classes: ['nsaid'], condition: 'liver', level: 'caution', why: L('Alguns anti-inflamatórios (como a nimesulida) sobrecarregam o fígado.', 'Some anti-inflammatories (like nimesulide) strain the liver.', 'Деякі протизапальні (як німесулід) навантажують печінку.') },
  { classes: ['nsaid'], condition: 'breastfeeding', level: 'caution', why: L('Confirme com o médico qual anti-inflamatório é seguro na amamentação.', 'Check with a doctor which anti-inflammatory is safe while breastfeeding.', 'Уточніть у лікаря, який протизапальний безпечний при годуванні.') },
  { classes: ['paracetamol'], condition: 'liver', level: 'caution', why: L('Com problema no fígado, use a menor dose e não passe de 2 g por dia.', 'With a liver problem, use the lowest dose and stay under 2 g a day.', 'При хворобі печінки — найменша доза, не більше 2 г на добу.') },
  { classes: ['metamizole'], condition: 'asthma', level: 'caution', why: L('A dipirona pode provocar crise em quem tem asma sensível a analgésicos.', 'Metamizole can trigger an attack in painkiller-sensitive asthma.', 'Метамізол може викликати напад при астмі, чутливій до знеболювальних.') },
  { classes: ['metamizole'], condition: 'pregnancy', level: 'caution', why: L('Evite dipirona no início e no fim da gravidez.', 'Avoid metamizole early and late in pregnancy.', 'Уникайте метамізолу на початку й наприкінці вагітності.') },
  { classes: ['opioid'], condition: 'epilepsy', level: 'avoid', why: L('O tramadol pode provocar convulsões.', 'Tramadol can cause seizures.', 'Трамадол може спричинити судоми.') },
  { classes: ['opioid'], condition: 'asthma', level: 'caution', why: L('Opioides deprimem a respiração.', 'Opioids depress breathing.', 'Опіоїди пригнічують дихання.') },
  { classes: ['opioid'], condition: 'pregnancy', level: 'avoid', why: L('Opioides não são indicados na gravidez sem orientação médica.', 'Opioids are not advised in pregnancy without a doctor.', 'Опіоїди не рекомендовані під час вагітності без лікаря.') },
  { classes: ['opioid'], condition: 'breastfeeding', level: 'avoid', why: L('O tramadol passa para o leite.', 'Tramadol passes into breast milk.', 'Трамадол проникає в молоко.') },
  { classes: ['steroid'], condition: 'diabetes', level: 'caution', why: L('Corticoides sobem a glicose; meça mais vezes enquanto usar.', 'Corticosteroids raise blood sugar; check it more often while using them.', 'Кортикостероїди підвищують цукор; частіше вимірюйте.') },
  { classes: ['steroid'], condition: 'hypertension', level: 'caution', why: L('Corticoides retêm líquido e podem subir a pressão.', 'Corticosteroids retain fluid and can raise blood pressure.', 'Кортикостероїди затримують рідину й можуть підвищити тиск.') },
  { classes: ['steroid'], condition: 'stomach', level: 'caution', why: L('Corticoides irritam o estômago: tome sempre com comida.', 'Corticosteroids irritate the stomach: always take them with food.', 'Кортикостероїди подразнюють шлунок: лише з їжею.') },
  { classes: ['steroid'], condition: 'glaucoma', level: 'caution', why: L('Corticoides podem aumentar a pressão do olho.', 'Corticosteroids can raise eye pressure.', 'Кортикостероїди можуть підвищити очний тиск.') },
  { classes: ['antihistamine-sedating'], condition: 'glaucoma', level: 'caution', why: L('Antialérgicos que dão sono podem piorar o glaucoma.', 'Sedating antihistamines can worsen glaucoma.', 'Седативні антигістамінні можуть погіршити глаукому.') },
  { classes: ['antihistamine-sedating'], condition: 'prostate', level: 'caution', why: L('Podem dificultar ainda mais para urinar.', 'They can make urinating even harder.', 'Можуть ще більше утруднити сечовипускання.') },
  { classes: ['antiemetic-5ht3'], condition: 'heart', level: 'caution', why: L('A ondansetrona pode alterar o ritmo do coração (QT).', 'Ondansetron can affect heart rhythm (QT).', 'Ондансетрон може впливати на ритм серця (QT).') },
  { classes: ['azole'], condition: 'heart', level: 'caution', why: L('O fluconazol pode alterar o ritmo do coração (QT).', 'Fluconazole can affect heart rhythm (QT).', 'Флуконазол може впливати на ритм серця (QT).') },
  { classes: ['azole'], condition: 'liver', level: 'caution', why: L('Antifúngicos orais sobrecarregam o fígado.', 'Oral antifungals strain the liver.', 'Пероральні протигрибкові навантажують печінку.') },
  { classes: ['azole'], condition: 'pregnancy', level: 'avoid', why: L('Fluconazol oral não é indicado na gravidez.', 'Oral fluconazole is not advised in pregnancy.', 'Флуконазол усередину не рекомендований під час вагітності.') },
  { classes: ['loop-diuretic'], condition: 'diabetes', level: 'caution', why: L('A furosemida pode alterar a glicose.', 'Furosemide can change blood sugar.', 'Фуросемід може змінювати рівень цукру.') },
  { classes: ['decongestant'], condition: 'hypertension', level: 'avoid', why: L('Descongestionantes sobem a pressão.', 'Decongestants raise blood pressure.', 'Судинозвужувальні підвищують тиск.') },
  { classes: ['decongestant'], condition: 'heart', level: 'avoid', why: L('Descongestionantes aceleram o coração.', 'Decongestants speed up the heart.', 'Судинозвужувальні прискорюють серцебиття.') },
  { classes: ['decongestant'], condition: 'glaucoma', level: 'avoid', why: L('Descongestionantes podem desencadear crise de glaucoma.', 'Decongestants can trigger a glaucoma attack.', 'Судинозвужувальні можуть спричинити напад глаукоми.') },
  { classes: ['decongestant'], condition: 'prostate', level: 'caution', why: L('Podem dificultar para urinar.', 'They can make urinating harder.', 'Можуть утруднити сечовипускання.') },
  { classes: ['iron'], condition: 'stomach', level: 'caution', why: L('O ferro irrita o estômago: tome com comida.', 'Iron irritates the stomach: take it with food.', 'Залізо подразнює шлунок: з їжею.') },
];

/** Leaflet warning kinds that match a condition, for medicines the rules above don't cover. */
export const WARNING_CONDITION: Partial<Record<string, ConditionId>> = {
  stomach: 'stomach', liver: 'liver', kidney: 'kidney', pregnancy: 'pregnancy', breastfeeding: 'breastfeeding',
};

export interface InteractionRule {
  a: DrugClass;
  b: DrugClass;
  /** avoid = don't combine; caution = only if needed, watch for it; space = fine, but hours apart. */
  level: 'avoid' | 'caution' | 'space';
  spaceHours?: number;
  why: LocalizedText;
}

export const INTERACTIONS: InteractionRule[] = [
  { a: 'nsaid', b: 'nsaid', level: 'avoid', why: L('Dois anti-inflamatórios juntos não aliviam mais e dobram o risco para estômago e rins. Escolha um.', 'Two anti-inflammatories together give no extra relief and double the risk to stomach and kidneys. Pick one.', 'Два протизапальні разом не дають більшого ефекту й подвоюють ризик для шлунка та нирок. Оберіть один.') },
  { a: 'nsaid', b: 'steroid', level: 'avoid', why: L('Anti-inflamatório com corticoide aumenta muito o risco de úlcera e sangramento no estômago.', 'An anti-inflammatory with a corticosteroid sharply raises the risk of stomach ulcers and bleeding.', 'Протизапальний разом із кортикостероїдом різко підвищує ризик виразки й кровотечі.') },
  { a: 'nsaid', b: 'anticoagulant', level: 'avoid', why: L('Anti-inflamatório com anticoagulante pode causar sangramento grave.', 'An anti-inflammatory with a blood thinner can cause serious bleeding.', 'Протизапальний з антикоагулянтом може спричинити серйозну кровотечу.') },
  { a: 'nsaid', b: 'antiplatelet', level: 'caution', why: L('Aumenta o risco de sangramento.', 'Raises the risk of bleeding.', 'Підвищує ризик кровотечі.') },
  { a: 'nsaid', b: 'ssri', level: 'caution', why: L('Junto com esse antidepressivo, o risco de sangramento no estômago aumenta.', 'With this antidepressant, the risk of stomach bleeding rises.', 'Разом із цим антидепресантом зростає ризик шлункової кровотечі.') },
  { a: 'nsaid', b: 'loop-diuretic', level: 'caution', why: L('O anti-inflamatório reduz o efeito do diurético e sobrecarrega os rins.', 'The anti-inflammatory weakens the diuretic and strains the kidneys.', 'Протизапальний послаблює діуретик і навантажує нирки.') },
  { a: 'nsaid', b: 'acei-arb', level: 'caution', why: L('O anti-inflamatório reduz o efeito do remédio de pressão e pode afetar os rins.', 'The anti-inflammatory weakens the blood-pressure medicine and can affect the kidneys.', 'Протизапальний послаблює ліки від тиску й може зашкодити ниркам.') },
  { a: 'opioid', b: 'ssri', level: 'avoid', why: L('Tramadol com esse antidepressivo pode causar síndrome serotoninérgica e convulsões.', 'Tramadol with this antidepressant can cause serotonin syndrome and seizures.', 'Трамадол із цим антидепресантом може спричинити серотоніновий синдром і судоми.') },
  { a: 'opioid', b: 'triptan', level: 'caution', why: L('Risco de síndrome serotoninérgica.', 'Risk of serotonin syndrome.', 'Ризик серотонінового синдрому.') },
  { a: 'opioid', b: 'antiemetic-5ht3', level: 'caution', why: L('A ondansetrona diminui o alívio da dor do tramadol, e juntos aumentam o risco serotoninérgico.', 'Ondansetron weakens tramadol\'s pain relief, and together they raise serotonin risk.', 'Ондансетрон послаблює знеболення трамадолом, а разом вони підвищують серотоніновий ризик.') },
  { a: 'opioid', b: 'sedative', level: 'avoid', why: L('Juntos podem deprimir perigosamente a respiração.', 'Together they can dangerously slow breathing.', 'Разом можуть небезпечно пригнітити дихання.') },
  { a: 'opioid', b: 'antihistamine-sedating', level: 'caution', why: L('Os dois dão sono; juntos a sonolência é forte. Não dirija.', 'Both cause drowsiness; together it is strong. Don\'t drive.', 'Обидва викликають сонливість; разом — сильну. Не керуйте авто.') },
  { a: 'opioid', b: 'opioid', level: 'avoid', why: L('Dois opioides juntos aumentam o risco de depressão respiratória.', 'Two opioids together raise the risk of slowed breathing.', 'Два опіоїди разом підвищують ризик пригнічення дихання.') },
  { a: 'antihistamine-sedating', b: 'sedative', level: 'caution', why: L('Sonolência forte; não dirija.', 'Strong drowsiness; don\'t drive.', 'Сильна сонливість; не керуйте авто.') },
  { a: 'antihistamine-sedating', b: 'antihistamine-sedating', level: 'avoid', why: L('Dois antialérgicos que dão sono somam os efeitos.', 'Two sedating antihistamines add up their effects.', 'Два седативні антигістамінні сумують ефекти.') },
  { a: 'antiemetic-5ht3', b: 'ssri', level: 'caution', why: L('Risco de síndrome serotoninérgica.', 'Risk of serotonin syndrome.', 'Ризик серотонінового синдрому.') },
  { a: 'antiemetic-5ht3', b: 'azole', level: 'caution', why: L('Os dois alteram o ritmo do coração (QT).', 'Both affect heart rhythm (QT).', 'Обидва впливають на ритм серця (QT).') },
  { a: 'antiemetic-5ht3', b: 'prokinetic', level: 'caution', why: L('Dois remédios para enjoo que alteram o ritmo do coração; use um.', 'Two anti-nausea medicines that affect heart rhythm; use one.', 'Два протиблювотні, що впливають на ритм серця; оберіть один.') },
  { a: 'azole', b: 'opioid', level: 'caution', why: L('O fluconazol aumenta o nível do tramadol no sangue.', 'Fluconazole raises tramadol levels in the blood.', 'Флуконазол підвищує рівень трамадолу в крові.') },
  { a: 'azole', b: 'steroid', level: 'caution', why: L('O fluconazol aumenta o efeito do corticoide.', 'Fluconazole increases the corticosteroid\'s effect.', 'Флуконазол посилює дію кортикостероїду.') },
  { a: 'azole', b: 'anticoagulant', level: 'avoid', why: L('O fluconazol aumenta muito o efeito do anticoagulante.', 'Fluconazole strongly increases the blood thinner\'s effect.', 'Флуконазол сильно посилює дію антикоагулянту.') },
  { a: 'azole', b: 'statin', level: 'caution', why: L('Aumenta o risco de dor e lesão muscular da estatina.', 'Raises the statin\'s risk of muscle pain and damage.', 'Підвищує ризик м\'язових ускладнень статину.') },
  { a: 'azole', b: 'macrolide', level: 'caution', why: L('Os dois alteram o ritmo do coração (QT).', 'Both affect heart rhythm (QT).', 'Обидва впливають на ритм серця (QT).') },
  { a: 'probiotic-yeast', b: 'azole', level: 'avoid', why: L('O antifúngico mata a levedura do probiótico: juntos o probiótico não funciona.', 'The antifungal kills the probiotic\'s yeast: together the probiotic does nothing.', 'Протигрибковий знищує дріжджі пробіотика: разом пробіотик не діє.') },
  { a: 'iron', b: 'ppi', level: 'space', spaceHours: 2, why: L('O protetor gástrico diminui a absorção do ferro. Tome o ferro longe dele.', 'The acid reducer lowers iron absorption. Take the iron apart from it.', 'Інгібітор помпи знижує засвоєння заліза. Приймайте окремо.') },
  { a: 'iron', b: 'antacid', level: 'space', spaceHours: 2, why: L('Antiácidos bloqueiam a absorção do ferro: 2 horas de intervalo.', 'Antacids block iron absorption: keep 2 hours apart.', 'Антациди блокують засвоєння заліза: 2 години між ними.') },
  { a: 'iron', b: 'levothyroxine', level: 'space', spaceHours: 4, why: L('O ferro reduz a absorção da levotiroxina: 4 horas de intervalo.', 'Iron lowers levothyroxine absorption: keep 4 hours apart.', 'Залізо знижує засвоєння левотироксину: 4 години між ними.') },
  { a: 'iron', b: 'quinolone', level: 'space', spaceHours: 2, why: L('O ferro inativa o antibiótico: 2 horas antes ou 6 depois.', 'Iron inactivates the antibiotic: 2 hours before or 6 after.', 'Залізо інактивує антибіотик: за 2 год до або через 6.') },
  { a: 'iron', b: 'tetracycline', level: 'space', spaceHours: 3, why: L('O ferro inativa o antibiótico: 3 horas de intervalo.', 'Iron inactivates the antibiotic: keep 3 hours apart.', 'Залізо інактивує антибіотик: 3 години між ними.') },
  { a: 'steroid', b: 'loop-diuretic', level: 'caution', why: L('Juntos fazem perder potássio (cãibras, fraqueza).', 'Together they deplete potassium (cramps, weakness).', 'Разом знижують калій (судоми, слабкість).') },
  { a: 'steroid', b: 'steroid', level: 'avoid', why: L('Dois corticoides orais ao mesmo tempo somam a dose. Use um.', 'Two oral corticosteroids at once add up the dose. Use one.', 'Два пероральні кортикостероїди сумують дозу. Оберіть один.') },
  { a: 'ppi', b: 'ppi', level: 'avoid', why: L('Dois protetores gástricos não protegem mais.', 'Two acid reducers protect no better.', 'Два інгібітори помпи не захищають краще.') },
  { a: 'antiemetic-5ht3', b: 'antiemetic-5ht3', level: 'avoid', why: L('A mesma classe duas vezes.', 'The same class twice.', 'Той самий клас двічі.') },
  { a: 'paracetamol', b: 'anticoagulant', level: 'caution', why: L('Paracetamol todos os dias pode aumentar o efeito da varfarina.', 'Daily paracetamol can boost warfarin\'s effect.', 'Щоденний парацетамол може посилити дію варфарину.') },
  { a: 'decongestant', b: 'decongestant', level: 'avoid', why: L('Dois descongestionantes sobem a pressão.', 'Two decongestants raise blood pressure.', 'Два судинозвужувальні підвищують тиск.') },
];

/** How long a dose keeps interacting after it's taken, by group (hours). */
export const ACTIVE_HOURS: Partial<Record<DrugClass, number>> = {
  azole: 72, steroid: 24, opioid: 12, nsaid: 12, 'antiemetic-5ht3': 12, 'antihistamine-sedating': 24, iron: 4,
};
export const DEFAULT_ACTIVE_HOURS = 8;

/** Groups that are easier on a sensitive stomach when taken with food, even if the leaflet allows either. */
export const FOOD_FOR_STOMACH: DrugClass[] = ['nsaid', 'steroid', 'iron', 'metamizole'];
