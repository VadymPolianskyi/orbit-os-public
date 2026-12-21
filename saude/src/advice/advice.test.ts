import { describe, it, expect } from 'vitest';
import { L, ME, WIFE, data, info, med, pkg } from '../test/fixtures';
import type { DoseLog, MedicalDocument, Medicine, Person } from '../types';
import { classesOf } from './knowledge';
import { blockingReasons, cabinetInteractions, conflictsFor, drugOf, interactionsBetween, labSignals, personFit, recommend, regularDrugs, timingFor } from './advice';

const NOW = new Date('2026-12-17T15:00:00');

const drug = (id: string, atc: string, inn: string, over: Partial<Medicine['info']> = {}, symptoms = ['headache']): Medicine =>
  med(id, {
    name: id,
    info: info({
      atcCode: atc,
      ingredients: [{ inn, name: L(inn), amount: 100, unit: 'mg', per: 'unit' }],
      indications: symptoms.map((s) => ({ symptomId: s, role: 'primary' as const, howItHelps: L('Ajuda') })),
      dosing: [{ population: 'adult', minAgeYears: 12, fixedUnits: 1, intervalMinHours: 8 }],
      ...over,
    }),
  });

const NIMESULIDA = drug('Nimesulida', 'M01AX17', 'nimesulide', {}, ['headache', 'muscle-pain']);
const MEFENAMICO = drug('Mefenamico', 'M01AG01', 'mefenamic acid', {}, ['headache']);
const DIPIRONA = drug('Dipirona', 'N02BB02', 'metamizole');
const TYLENOL = drug('Tylenol', 'N02BE01', 'paracetamol');
const PREDNISONA = drug('Prednisona', 'H02AB07', 'prednisone', {}, ['hives']);
const TRAMADOL = drug('Tramadol', 'N02AX02', 'tramadol', {}, ['back-pain']);
const ONDANSETRONA = drug('Ondansetrona', 'A04AA01', 'ondansetron', {}, ['nausea']);
const REPOFLOR = drug('Repoflor', 'A07FA02', 'saccharomyces boulardii', {}, ['diarrhea']);
const FLUCONAZOL = drug('Fluconazol', 'J02AC01', 'fluconazole', {}, ['fungal']);
const NORIPURUM = drug('Noripurum', 'B03AB05', 'ferripolimaltose', {}, []);
const OMEPRAZOL = drug('Omeprazol', 'A02BC01', 'omeprazole', {}, ['heartburn']);

const withHealth = (p: Person, health: Partial<NonNullable<Person['health']>>): Person => ({ ...p, health: { conditions: [], allergies: [], regular: [], ...health } });
const dose = (medicineId: string, hoursAgo: number, personId = 'p1'): DoseLog => ({ id: `${medicineId}-${hoursAgo}`, personId, medicineId, units: 1, takenAt: new Date(NOW.getTime() - hoursAgo * 3600000).toISOString() });
const lab = (personId: string, date: string, results: { analyteKey: string; value: number; refHigh?: number }[]): MedicalDocument =>
  ({
    id: `lab-${date}`, personId, files: [], type: 'lab', tags: [], date, uploadedAt: `${date}T10:00:00Z`,
    ai: { summary: L(''), model: 'code:lab-pdf', readAt: '', labResults: results.map((r) => ({ ...r, label: L(r.analyteKey) })) },
  }) as MedicalDocument;

describe('drug groups', () => {
  it('come from the ATC code, or from the ingredient name people type', () => {
    expect([...classesOf('M01AX17', [])]).toEqual(['nsaid']);
    expect([...classesOf('H02AB06', [])]).toEqual(['steroid']);
    expect([...classesOf('R01AD09', [])]).toEqual(['steroid-local']); // a nasal spray is not an oral corticosteroid
    expect([...classesOf(undefined, ['losartana'])]).toEqual(['acei-arb']);
    expect([...classesOf(undefined, ['Dipirona'])]).toEqual(['metamizole']);
    expect([...classesOf('M01AX05', ['glucosamine'])]).toEqual([]); // glucosamine is M01AX but not an NSAID
  });
});

describe('interactions', () => {
  it('two anti-inflammatories: don\'t combine', () => {
    const [i] = interactionsBetween(drugOf(NIMESULIDA), drugOf(MEFENAMICO));
    expect(i.level).toBe('avoid');
    expect(i.why.pt).toMatch(/Dois anti-inflamatórios/);
  });

  it('anti-inflammatory with a corticosteroid: avoid', () => {
    expect(interactionsBetween(drugOf(PREDNISONA), drugOf(NIMESULIDA)).map((i) => i.level)).toEqual(['avoid']);
  });

  it('cabinet pairs that need care: tramadol + ondansetron, fluconazole + Repoflor, iron + omeprazole', () => {
    expect(interactionsBetween(drugOf(TRAMADOL), drugOf(ONDANSETRONA))[0].level).toBe('caution');
    expect(interactionsBetween(drugOf(REPOFLOR), drugOf(FLUCONAZOL))[0].level).toBe('avoid');
    expect(interactionsBetween(drugOf(NORIPURUM), drugOf(OMEPRAZOL))[0]).toMatchObject({ level: 'space', spaceHours: 2 });
  });

  it('the same substance in two products is one interaction, not also "two of a group"', () => {
    const other = drug('Paracetamol EMS', 'N02BE01', 'paracetamol');
    expect(interactionsBetween(drugOf(TYLENOL), drugOf(other)).map((i) => i.key)).toEqual(['same']);
  });

  it('no interaction between paracetamol and metamizole', () => {
    expect(interactionsBetween(drugOf(TYLENOL), drugOf(DIPIRONA))).toEqual([]);
  });
});

describe('conflicts with what the person took and takes', () => {
  const meds = [NIMESULIDA, MEFENAMICO, PREDNISONA, FLUCONAZOL, REPOFLOR, NORIPURUM, OMEPRAZOL];

  it('a dose taken 3 h ago still counts; one taken 2 days ago doesn\'t', () => {
    const recent = conflictsFor(MEFENAMICO, 'p1', { medicines: meds, people: [ME], doseLog: [dose('Nimesulida', 3)] }, NOW);
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ source: 'recent', level: 'avoid' });
    expect(recent[0].until!.getTime()).toBe(NOW.getTime() + 9 * 3600000); // NSAID acts ~12 h
    expect(conflictsFor(MEFENAMICO, 'p1', { medicines: meds, people: [ME], doseLog: [dose('Nimesulida', 48)] }, NOW)).toEqual([]);
  });

  it('only the person\'s own doses count', () => {
    expect(conflictsFor(MEFENAMICO, 'p1', { medicines: meds, people: [ME, WIFE], doseLog: [dose('Nimesulida', 1, 'p2')] }, NOW)).toEqual([]);
  });

  it('fluconazole keeps interacting for 3 days', () => {
    const c = conflictsFor(REPOFLOR, 'p1', { medicines: meds, people: [ME], doseLog: [dose('Fluconazol', 48)] }, NOW);
    expect(c.map((x) => x.level)).toEqual(['avoid']);
  });

  it('"space" interactions last only the gap: iron 3 h after omeprazole is fine', () => {
    expect(conflictsFor(NORIPURUM, 'p1', { medicines: meds, people: [ME], doseLog: [dose('Omeprazol', 1)] }, NOW)[0]).toMatchObject({ level: 'space' });
    expect(conflictsFor(NORIPURUM, 'p1', { medicines: meds, people: [ME], doseLog: [dose('Omeprazol', 3)] }, NOW)).toEqual([]);
  });

  it('a daily medicine typed by name is matched by its ingredient', () => {
    const me = withHealth(ME, { regular: [{ name: 'Losartana 50 mg' }, { medicineId: 'Prednisona' }] });
    expect(regularDrugs(me, meds).map((d) => [...d.classes])).toEqual([['acei-arb'], ['steroid']]);
    const c = conflictsFor(NIMESULIDA, 'p1', { medicines: meds, people: [me], doseLog: [] }, NOW);
    expect(c.map((x) => [x.source, x.level, x.with.name])).toEqual([
      ['regular', 'caution', 'Losartana 50 mg'],
      ['regular', 'avoid', 'Prednisona'],
    ]);
  });
});

describe('does it suit this person', () => {
  it('nobody told Saúde anything: fine', () => {
    expect(personFit(NIMESULIDA, ME)).toEqual({ level: 'ok', reasons: [] });
  });

  it('sensitive stomach: anti-inflammatories are out, paracetamol is fine', () => {
    const me = withHealth(ME, { conditions: ['stomach'] });
    expect(personFit(NIMESULIDA, me).level).toBe('avoid');
    expect(personFit(TYLENOL, me).level).toBe('ok');
  });

  it('allergy by ingredient in either language, by group, and cross-reaction', () => {
    expect(personFit(DIPIRONA, withHealth(ME, { allergies: ['dipirona'] })).level).toBe('avoid');
    expect(personFit(NIMESULIDA, withHealth(ME, { allergies: ['anti-inflamatório'] })).level).toBe('avoid');
    const cross = personFit(NIMESULIDA, withHealth(ME, { allergies: ['ibuprofeno'] }));
    expect(cross.level).toBe('caution');
    expect(cross.reasons[0].text.pt).toMatch(/reação cruzada/);
    expect(personFit(TYLENOL, withHealth(ME, { allergies: ['dipirona'] })).level).toBe('ok');
  });

  it('exams count as a hint: high fasting glucose makes corticosteroids "caution", never "avoid"', () => {
    const docs = [lab('p1', '2026-10-26', [{ analyteKey: 'glucose', value: 105 }])];
    expect(labSignals(ME, docs).map((s) => s.condition)).toEqual(['diabetes']);
    const fit = personFit(PREDNISONA, ME, docs);
    expect(fit.level).toBe('caution');
    expect(fit.reasons[0]).toMatchObject({ source: 'lab', condition: 'diabetes' });
    expect(fit.reasons[0].text.pt).toMatch(/Glicose de jejum 105 mg\/dL no exame de 26\/10\/2026/);
  });

  it('only the latest exam counts, and someone else\'s exams never do', () => {
    const docs = [lab('p1', '2026-08-12', [{ analyteKey: 'glucose', value: 110 }]), lab('p1', '2026-10-26', [{ analyteKey: 'glucose', value: 92 }])];
    expect(labSignals(ME, docs)).toEqual([]);
    expect(labSignals(WIFE, [lab('p1', '2026-10-26', [{ analyteKey: 'glucose', value: 130 }])])).toEqual([]);
  });

  it('low eGFR flags the kidneys; a marked condition is not repeated from the exam', () => {
    const docs = [lab('p1', '2026-10-26', [{ analyteKey: 'egfr', value: 52 }])];
    expect(personFit(NIMESULIDA, ME, docs).reasons.map((r) => [r.source, r.level])).toEqual([['lab', 'caution']]);
    expect(personFit(NIMESULIDA, withHealth(ME, { conditions: ['kidney'] }), docs).reasons.map((r) => [r.source, r.level])).toEqual([['condition', 'avoid']]);
  });

  it('falls back to the leaflet\'s own warning for conditions no rule covers', () => {
    const omep = { ...OMEPRAZOL, info: { ...OMEPRAZOL.info!, warnings: [{ kind: 'liver' as const, text: L('Cuidado no fígado') }] } };
    const fit = personFit(omep, withHealth(ME, { conditions: ['liver'] }));
    expect(fit).toEqual({ level: 'caution', reasons: [{ level: 'caution', source: 'leaflet', condition: 'liver', text: L('Cuidado no fígado') }] });
  });
});

describe('how to take it', () => {
  it('with food for a sensitive stomach, even when the leaflet allows either', () => {
    expect(timingFor(DIPIRONA, withHealth(ME, { conditions: ['stomach'] }))).toMatchObject({ food: 'with', foodForStomach: true });
    expect(timingFor(DIPIRONA, ME)).toMatchObject({ food: 'either', foodForStomach: false });
    expect(timingFor(TYLENOL, withHealth(ME, { conditions: ['stomach'] }))).toMatchObject({ food: 'either' });
  });

  it('warns about drowsiness for sedating medicines', () => {
    expect(timingFor(TRAMADOL, ME)?.drowsy).toBe(true);
    expect(timingFor(TYLENOL, ME)?.drowsy).toBe(false);
  });
});

describe('recommendation for a symptom', () => {
  const cabinet = (people = [ME, WIFE], doseLog: DoseLog[] = [], documents: MedicalDocument[] = []) =>
    data({
      medicines: [NIMESULIDA, MEFENAMICO, DIPIRONA, TYLENOL],
      packages: ['Nimesulida', 'Mefenamico', 'Dipirona', 'Tylenol'].map((m) => pkg(`b-${m}`, m, '2028-01')),
      people,
      doseLog,
      documents,
    });

  it('picks one best option, lists the rest, and warns which ones not to combine', () => {
    const r = recommend(cabinet(), 'headache', 'p1', NOW);
    expect(r.best?.match.medicine.name).toBe('Dipirona');
    expect(r.alternatives.map((o) => o.match.medicine.name)).toEqual(['Mefenamico', 'Nimesulida', 'Tylenol']);
    expect(r.dontCombine.map((p) => [p.a.match.medicine.name, p.b.match.medicine.name])).toEqual([['Mefenamico', 'Nimesulida']]);
    expect(r.knowsPerson).toBe(false);
  });

  it('differs per person: Joyce with a sensitive stomach gets no anti-inflammatory', () => {
    const joyce = withHealth({ ...WIFE, name: 'Joyce' }, { conditions: ['stomach'] });
    const r = recommend(cabinet([ME, joyce]), 'headache', 'p2', NOW);
    expect([r.best, ...r.alternatives].map((o) => o!.match.medicine.name)).toEqual(['Dipirona', 'Tylenol']);
    expect(r.notForYou.map((o) => o.match.medicine.name)).toEqual(['Mefenamico', 'Nimesulida']);
    expect(r.notForYou[0].fit.reasons[0].text.pt).toMatch(/estômago/);
    expect(r.knowsPerson).toBe(true);
    // and Vadym, with no profile, still gets all four
    expect(recommend(cabinet([ME, joyce]), 'headache', 'p1', NOW).notForYou).toEqual([]);
  });

  it('after a Nimesulida 3 h ago, Ácido mefenâmico moves to "not for you" with the reason', () => {
    const r = recommend(cabinet([ME, WIFE], [dose('Nimesulida', 3)]), 'headache', 'p1', NOW);
    const mef = r.notForYou.find((o) => o.match.medicine.name === 'Mefenamico')!;
    expect(mef.conflicts[0]).toMatchObject({ source: 'recent', level: 'avoid' });
    expect(r.best?.match.medicine.name).toBe('Dipirona');
  });

  it('a cautioned option ranks after a clean one', () => {
    const me = withHealth(ME, { conditions: ['asthma'] }); // NSAIDs and metamizole: caution
    const r = recommend(cabinet([me, WIFE]), 'headache', 'p1', NOW);
    expect(r.best?.match.medicine.name).toBe('Tylenol');
    expect(r.alternatives.every((o) => o.verdict === 'caution')).toBe(true);
  });
});

describe('medicine page', () => {
  it('lists the cabinet medicines it interacts with, worst first, skipping archived ones', () => {
    const archived = { ...MEFENAMICO, id: 'old', name: 'Old', archived: 'used-up' as const };
    const list = cabinetInteractions(NIMESULIDA, [NIMESULIDA, TYLENOL, MEFENAMICO, PREDNISONA, archived, drug('Losartan', 'C09CA01', 'losartan')]);
    expect(list.map((x) => [x.other.name, x.interactions[0].level])).toEqual([
      ['Mefenamico', 'avoid'],
      ['Prednisona', 'avoid'],
      ['Losartan', 'caution'],
    ]);
  });

  it('asks before logging only for "avoid" reasons', () => {
    const fit = personFit(NIMESULIDA, withHealth(ME, { conditions: ['stomach', 'asthma'] }));
    const c = conflictsFor(MEFENAMICO, 'p1', { medicines: [NIMESULIDA, MEFENAMICO], people: [ME], doseLog: [dose('Nimesulida', 2)] }, NOW);
    const b = blockingReasons(fit, c);
    expect(b.fit.map((r) => r.condition)).toEqual(['stomach']);
    expect(b.conflicts).toHaveLength(1);
  });
});
