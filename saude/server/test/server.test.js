import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { loadApp, readData, geminiText, TYLENOL_INFO, makeTempDataFile } from './loadApp.js';

const IDENTIFY_TEXT = 'IDENTIFIED: yes\nTylenol 750 mg, paracetamol 750 mg, comprimido revestido.';
const SOURCES = [{ url: 'https://consultas.anvisa.gov.br/bula/tylenol', title: 'Bula Tylenol' }];

/** Fake Gemini: identify call (has tools) → facts; structure call → info JSON. */
function fakeGemini(info = TYLENOL_INFO) {
  return (key, body) => (body.tools ? geminiText(IDENTIFY_TEXT, { sources: SOURCES }) : geminiText(JSON.stringify(info), { input: 300, output: 900 }));
}

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('medicines: add, classify, review', () => {
  it('adds a medicine with a box and classifies it with exactly 2 Gemini calls', async () => {
    const { app, calls, worker, dataFile } = loadApp({ generateContent: fakeGemini() });
    const res = await request(app).post('/api/medicines').send({ name: 'Tylenol 750', package: { expiresOn: '2027-08', quantity: 20, location: 'Banheiro' } });
    expect(res.status).toBe(201);
    expect(res.body.medicine.aiState).toBe('queued');
    await worker.kick();

    expect(calls).toHaveLength(2);
    expect(calls[0].tools).toEqual([{ google_search: {} }]);
    expect(calls[1].tools).toBeUndefined();
    expect(calls[1].generationConfig.responseSchema).toBeDefined();

    const med = readData(dataFile).medicines[0];
    expect(med.status).toBe('needs-review');
    expect(med.aiState).toBeUndefined();
    expect(med.info.ingredients[0]).toMatchObject({ inn: 'paracetamol', amount: 750 });
    expect(med.info.atcCode).toBe('N02BE01');
    // unknown symptom ids and unknown person ids are dropped
    expect(med.info.indications.map((i) => i.symptomId)).toEqual(['headache', 'fever']);
    expect(Object.keys(med.info.forPerson)).toEqual(['p1', 'p2']);
    expect(med.infoSources).toEqual(SOURCES);
    expect(readData(dataFile).packages[0]).toMatchObject({ medicineId: med.id, expiresOn: '2027-08', quantity: 20 });
    expect(readData(dataFile).aiUsage.map((u) => u.step)).toEqual(['identify', 'structure']);
  });

  it('sends both body profiles under neutral ids, without names', async () => {
    const { app, calls, worker } = loadApp({ generateContent: fakeGemini() });
    await request(app).patch('/api/people/p1').send({ weightKg: 82, heightCm: 181, birthYear: 1992, gender: 'male' });
    await request(app).patch('/api/people/p2').send({ weightKg: 60, heightCm: 165, birthYear: 1994 });
    await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    const prompt = calls[1].contents[0].parts[0].text;
    expect(prompt).toContain('- p1: sex male');
    expect(prompt).toContain('weight 82 kg');
    expect(prompt).toContain('- p2: sex female');
    expect(prompt).not.toContain('Vadym');
    expect(prompt).not.toContain('Esposa');
  });

  it('stores the body data it was based on', async () => {
    const { app, worker, dataFile } = loadApp({ generateContent: fakeGemini() });
    await request(app).patch('/api/people/p1').send({ weightKg: 82 });
    await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    expect(readData(dataFile).medicines[0].infoBasedOn.p1).toEqual({ weightKg: 82 });
  });

  it('confirming marks it verified', async () => {
    const { app, worker } = loadApp({ generateContent: fakeGemini() });
    const { body } = await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    const res = await request(app).patch(`/api/medicines/${body.medicine.id}`).send({ status: 'verified' });
    expect(res.body.status).toBe('verified');
    expect(res.body.verifiedAt).toBeDefined();
  });

  it('cannot confirm a medicine without info', async () => {
    const { app } = loadApp();
    const { body } = await request(app).post('/api/medicines').send({ name: 'X', classify: false });
    const res = await request(app).patch(`/api/medicines/${body.medicine.id}`).send({ status: 'verified' });
    expect(res.status).toBe(400);
  });
});

describe('token budget', () => {
  it('auto-classify off: adding makes no call', async () => {
    const { app, calls, worker } = loadApp({ generateContent: fakeGemini() });
    await request(app).patch('/api/settings').send({ autoClassifyOnAdd: false });
    const { body } = await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    expect(body.medicine.aiState).toBeUndefined();
    await worker.kick();
    expect(calls).toHaveLength(0);
  });

  it('reading state, editing packages and logging doses never call Gemini', async () => {
    const { app, calls, worker } = loadApp({ generateContent: fakeGemini() });
    const { body } = await request(app).post('/api/medicines').send({ name: 'Tylenol 750', package: { expiresOn: '2027-08' } });
    await worker.kick();
    const before = calls.length;
    await request(app).get('/api/state');
    await request(app).patch(`/api/packages/${body.package.id}`).send({ location: 'Cozinha' });
    await request(app).post('/api/doses').send({ personId: 'p1', medicineId: body.medicine.id, units: 1 });
    await request(app).patch('/api/people/p1').send({ weightKg: 70, fromFitness: true });
    await worker.kick();
    expect(calls.length).toBe(before);
  });

  it('a failed medicine is not retried until the user asks', async () => {
    let n = 0;
    const { app, calls, worker, dataFile } = loadApp({
      generateContent: (k, body) => {
        n++;
        if (body.tools) return geminiText('IDENTIFIED: no — this is not a medicine name');
        return geminiText('{}');
      },
    });
    const { body } = await request(app).post('/api/medicines').send({ name: 'asdf' });
    await worker.kick();
    let med = readData(dataFile).medicines[0];
    expect(med.status).toBe('failed');
    expect(med.statusReason).toBe('this is not a medicine name');
    expect(calls).toHaveLength(1); // identify said no → no structure call
    await worker.kick();
    expect(calls).toHaveLength(1);
    // Retry
    const retry = await request(app).post(`/api/medicines/${body.medicine.id}/classify`);
    expect(retry.status).toBe(202);
    await worker.kick();
    expect(calls).toHaveLength(2);
    expect(n).toBe(2);
    med = readData(dataFile).medicines[0];
    expect(med.status).toBe('failed');
  });

  it('a transient error is retried at most twice within one attempt', async () => {
    const { GeminiApiError } = await import('../ai/gemini.js');
    let n = 0;
    const { app, worker, dataFile } = loadApp({
      generateContent: () => {
        n++;
        throw new GeminiApiError('Gemini API 503', { status: 503 });
      },
    });
    // GeminiApiError class identity: the loader re-requires modules, so throw the fresh one
    const gemini = (await import('node:module')).createRequire(import.meta.url)('../ai/gemini.js');
    gemini.generateContent = async () => {
      n++;
      throw new gemini.GeminiApiError('Gemini API 503', { status: 503 });
    };
    void GeminiApiError;
    await request(app).post('/api/medicines').send({ name: 'Tylenol' });
    await worker.kick();
    expect(n).toBe(3);
    expect(readData(dataFile).medicines[0].status).toBe('failed');
  });

  it('no key: items wait queued and nothing is called', async () => {
    const { app, calls, worker, dataFile } = loadApp({ generateContent: fakeGemini(), key: null });
    await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    expect(calls).toHaveLength(0);
    expect(readData(dataFile).medicines[0].aiState).toBe('queued');
    const state = await request(app).get('/api/state');
    expect(state.body.ai.hasKey).toBe(false);
  });

  it('info written by hand cancels a queued lookup (it used to still spend 2 calls)', async () => {
    const { app, calls, worker, dataFile } = loadApp({ generateContent: fakeGemini(), key: null });
    const { body } = await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    expect(readData(dataFile).medicines[0].aiState).toBe('queued');
    await request(app).patch(`/api/medicines/${body.medicine.id}`).send({ info: TYLENOL_INFO }).expect(200);
    const med = readData(dataFile).medicines[0];
    expect(med.aiState).toBeUndefined();
    expect(med.status).toBe('needs-review');
    expect(med.infoSource).toBe('manual');
    process.env.GEMINI_API_KEY = 'test-key';
    await worker.kick();
    expect(calls).toHaveLength(0);
  });

  it('refuses a second classify while one is queued', async () => {
    const { app } = loadApp({ key: null });
    const { body } = await request(app).post('/api/medicines').send({ name: 'Tylenol' });
    const res = await request(app).post(`/api/medicines/${body.medicine.id}/classify`);
    expect(res.status).toBe(409);
  });

  it('counts calls and tokens this month', async () => {
    const { app, worker } = loadApp({ generateContent: fakeGemini() });
    await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    const { body } = await request(app).get('/api/state');
    expect(body.ai.callsThisMonth).toBe(2);
    expect(body.ai.tokensThisMonth).toBe(150 + 1200);
    expect(body.data.aiUsage).toBeUndefined();
  });
});

describe('refresh info', () => {
  async function classified() {
    let version = 1;
    const ctx = loadApp({
      generateContent: (k, body) => {
        if (body.tools) return geminiText(IDENTIFY_TEXT);
        const info = structuredClone(TYLENOL_INFO);
        if (version === 2) info.summary = { pt: 'Nova versão', uk: 'Нова', en: 'New version' };
        return geminiText(JSON.stringify(info));
      },
    });
    const { body } = await request(ctx.app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await ctx.worker.kick();
    await request(ctx.app).patch(`/api/medicines/${body.medicine.id}`).send({ status: 'verified' });
    version = 2;
    return { ...ctx, id: body.medicine.id };
  }

  it('produces a proposal and keeps the verified info until accepted', async () => {
    const { app, worker, dataFile, id, calls } = await classified();
    await request(app).post(`/api/medicines/${id}/classify`);
    await worker.kick();
    expect(calls).toHaveLength(4);
    const med = readData(dataFile).medicines[0];
    expect(med.status).toBe('verified');
    expect(med.info.summary.en).toBe('Painkiller and fever reducer.');
    expect(med.proposal.info.summary.en).toBe('New version');
  });

  it('accept applies it and keeps the old one in history; restore undoes', async () => {
    const { app, worker, id } = await classified();
    await request(app).post(`/api/medicines/${id}/classify`);
    await worker.kick();
    const acc = await request(app).post(`/api/medicines/${id}/proposal/accept`);
    expect(acc.body.info.summary.en).toBe('New version');
    expect(acc.body.infoHistory[0].info.summary.en).toBe('Painkiller and fever reducer.');
    expect(acc.body.proposal).toBeUndefined();
    const undo = await request(app).post(`/api/medicines/${id}/history/0/restore`);
    expect(undo.body.info.summary.en).toBe('Painkiller and fever reducer.');
    expect(undo.body.infoHistory[0].info.summary.en).toBe('New version');
  });

  it('reject drops the proposal', async () => {
    const { app, worker, id } = await classified();
    await request(app).post(`/api/medicines/${id}/classify`);
    await worker.kick();
    const rej = await request(app).post(`/api/medicines/${id}/proposal/reject`);
    expect(rej.body.proposal).toBeUndefined();
    expect(rej.body.info.summary.en).toBe('Painkiller and fever reducer.');
  });

  it('a failed refresh keeps the info and records the error', async () => {
    const { app, worker, id, dataFile } = await classified();
    const gemini = (await import('node:module')).createRequire(import.meta.url)('../ai/gemini.js');
    gemini.generateContent = async () => geminiText('IDENTIFIED: no — unclear');
    await request(app).post(`/api/medicines/${id}/classify`);
    await worker.kick();
    const med = readData(dataFile).medicines[0];
    expect(med.status).toBe('verified');
    expect(med.aiError.message).toBe('unclear');
  });
});

describe('packages and doses', () => {
  it('validates expiry dates', async () => {
    const { app } = loadApp();
    const res = await request(app).post('/api/medicines').send({ name: 'X', classify: false, package: { expiresOn: '08/2027' } });
    expect(res.status).toBe(400);
  });

  it('a dose decrements the box it came from', async () => {
    const { app, dataFile } = loadApp();
    const { body } = await request(app).post('/api/medicines').send({ name: 'X', classify: false, package: { expiresOn: '2027-08', quantity: 10 } });
    const dose = await request(app).post('/api/doses').send({ personId: 'p2', medicineId: body.medicine.id, units: 2, packageId: body.package.id, symptomId: 'headache' });
    expect(dose.status).toBe(201);
    expect(readData(dataFile).packages[0].quantity).toBe(8);
    expect(readData(dataFile).doseLog[0]).toMatchObject({ personId: 'p2', units: 2, symptomId: 'headache' });
  });

  it('rejects a dose for an unknown person', async () => {
    const { app } = loadApp();
    const { body } = await request(app).post('/api/medicines').send({ name: 'X', classify: false });
    const res = await request(app).post('/api/doses').send({ personId: 'nobody', medicineId: body.medicine.id, units: 1 });
    expect(res.status).toBe(404);
  });

  it('deleting a medicine removes its packages', async () => {
    const { app, dataFile } = loadApp();
    const { body } = await request(app).post('/api/medicines').send({ name: 'X', classify: false, package: { expiresOn: '2027-08' } });
    await request(app).delete(`/api/medicines/${body.medicine.id}`).expect(204);
    expect(readData(dataFile).packages).toEqual([]);
  });
});

describe('people', () => {
  it('rejects nonsense body values', async () => {
    const { app } = loadApp();
    expect((await request(app).patch('/api/people/p1').send({ weightKg: -3 })).status).toBe(400);
    expect((await request(app).patch('/api/people/p1').send({ gender: 'x' })).status).toBe(400);
  });

  it('marks a fitness sync', async () => {
    const { app } = loadApp();
    const res = await request(app).patch('/api/people/p1').send({ weightKg: 81.5, fromFitness: true });
    expect(res.body.bodySyncedAt).toBeDefined();
  });

  it('stores a health profile and keeps only known conditions and clean text', async () => {
    const { app, dataFile } = loadApp();
    const res = await request(app)
      .patch('/api/people/p1')
      .send({ health: { conditions: ['stomach', 'stomach', 'asthma'], allergies: [' Dipirona ', ''], regular: [{ name: 'Losartana 50 mg', inn: 'Losartan' }, { foo: 1 }] } })
      .expect(200);
    expect(res.body.health).toEqual({ conditions: ['stomach', 'asthma'], allergies: ['dipirona'], regular: [{ name: 'Losartana 50 mg', inn: 'losartan' }] });
    expect(readData(dataFile).people[0].health.conditions).toEqual(['stomach', 'asthma']);
    expect((await request(app).patch('/api/people/p1').send({ health: { conditions: ['flu'] } })).status).toBe(400);
    expect((await request(app).patch('/api/people/p1').send({ health: 'x' })).status).toBe(400);
  });

  it('never sends the health profile to Gemini', async () => {
    const { app, calls, worker } = loadApp({ generateContent: fakeGemini() });
    // values that never occur in the prompts themselves ("stomach" does: it's a warning kind)
    await request(app).patch('/api/people/p1').send({ birthYear: 1992, health: { conditions: ['epilepsy', 'glaucoma'], allergies: ['dipirona'], regular: [{ name: 'Losartana', inn: 'losartan' }] } });
    await request(app).post('/api/medicines').send({ name: 'Tylenol 750' });
    await worker.kick();
    const sent = JSON.stringify(calls);
    expect(sent).toContain('age 34');
    for (const word of ['epilepsy', 'glaucoma', 'dipirona', 'losartan', 'Losartana', 'health']) expect(sent).not.toContain(word);
  });

  it('defaults: you and your wife, Portuguese', async () => {
    const { app } = loadApp();
    const { body } = await request(app).get('/api/state');
    expect(body.data.people.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(body.data.settings.lang).toBe('pt');
  });
});

describe('documents', () => {
  const LAB = {
    type: 'lab',
    date: '2026-11-12',
    title: 'Hemograma + lipidograma',
    provider: 'Fleury',
    summary: { pt: 'Dois valores fora.', uk: 'Два поза.', en: 'Two out of range.' },
    labResults: [
      { analyteKey: 'LDL Cholesterol', label: { pt: 'Colesterol LDL', uk: 'ЛПНЩ', en: 'LDL' }, value: '142', unit: 'mg/dL', refRange: '< 130', refHigh: 130, flag: 'high' },
      { analyteKey: 'hemoglobin', label: { pt: 'Hemoglobina', uk: 'Гемоглобін', en: 'Hemoglobin' }, value: '14,8', unit: 'g/dL' },
    ],
    prescribed: [],
  };

  it('uploads, stores the file and reads it with one call', async () => {
    const { app, worker, calls, dataFile } = loadApp({ generateContent: () => geminiText(JSON.stringify(LAB)) });
    const res = await request(app).post('/api/documents').send({ personId: 'p1', files: [{ name: 'exame.png', mime: 'image/png', base64: PNG_1PX }] });
    expect(res.status).toBe(201);
    await worker.kick();
    expect(calls).toHaveLength(1);
    expect(calls[0].contents[0].parts[1].inlineData.mimeType).toBe('image/png');
    expect(calls[0].contents[0].parts[0].text).not.toMatch(/weight|kg/);
    const doc = readData(dataFile).documents[0];
    expect(doc).toMatchObject({ type: 'lab', date: '2026-11-12', title: 'Hemograma + lipidograma', provider: 'Fleury' });
    expect(doc.ai.labResults[0]).toMatchObject({ analyteKey: 'ldl-cholesterol', value: 142, flag: 'high' });
    expect(doc.ai.labResults[1].value).toBe(14.8);
    const file = path.join(path.dirname(dataFile), 'documents', 'p1', doc.id, doc.files[0].storedAs);
    expect(fs.existsSync(file)).toBe(true);
    const got = await request(app).get(`/api/documents/${doc.id}/files/0`);
    expect(got.status).toBe(200);
  });

  it('a refresh does not overwrite fields the user edited', async () => {
    const { app, worker, dataFile } = loadApp({ generateContent: () => geminiText(JSON.stringify(LAB)) });
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [{ name: 'a.png', mime: 'image/png', base64: PNG_1PX }] });
    await worker.kick();
    await request(app).patch(`/api/documents/${body.id}`).send({ title: 'Meu exame anual' });
    await request(app).post(`/api/documents/${body.id}/read`).expect(202);
    await worker.kick();
    const doc = readData(dataFile).documents[0];
    expect(doc.title).toBe('Meu exame anual');
    expect(doc.provider).toBe('Fleury');
  });

  it('AI reading off: no call', async () => {
    const { app, worker, calls } = loadApp({ generateContent: () => geminiText(JSON.stringify(LAB)) });
    await request(app).patch('/api/settings').send({ aiReadDocuments: false });
    await request(app).post('/api/documents').send({ personId: 'p2', title: 'Receita', type: 'prescription', files: [{ name: 'r.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF-1.4').toString('base64') }] });
    await worker.kick();
    expect(calls).toHaveLength(0);
  });

  it('rejects unsupported files', async () => {
    const { app } = loadApp();
    const res = await request(app).post('/api/documents').send({ personId: 'p1', files: [{ name: 'x.exe', mime: 'application/x-msdownload', base64: 'AAAA' }] });
    expect(res.status).toBe(400);
  });

  it('delete moves files to the trash; restore brings them back', async () => {
    const { app, dataFile } = loadApp();
    await request(app).patch('/api/settings').send({ aiReadDocuments: false });
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [{ name: 'a.png', mime: 'image/png', base64: PNG_1PX }] });
    const live = path.join(path.dirname(dataFile), 'documents', 'p1', body.id);
    await request(app).delete(`/api/documents/${body.id}`).expect(204);
    expect(fs.existsSync(live)).toBe(false);
    expect(readData(dataFile).documents[0].deletedAt).toBeDefined();
    await request(app).post(`/api/documents/${body.id}/restore`).expect(200);
    expect(fs.existsSync(live)).toBe(true);
  });

  it('exports selected documents as a zip', async () => {
    const { app } = loadApp();
    await request(app).patch('/api/settings').send({ aiReadDocuments: false });
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', title: 'Exame', files: [{ name: 'a.png', mime: 'image/png', base64: PNG_1PX }] });
    const res = await request(app).get(`/api/documents/export?ids=${body.id}`).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
  });
});

describe('backup', () => {
  it('export → import round-trips data and files', async () => {
    const first = loadApp();
    await request(first.app).patch('/api/settings').send({ aiReadDocuments: false });
    await request(first.app).post('/api/medicines').send({ name: 'Dorflex', classify: false, package: { expiresOn: '2026-03' } });
    await request(first.app).post('/api/documents').send({ personId: 'p2', title: 'Vacina', files: [{ name: 'v.png', mime: 'image/png', base64: PNG_1PX }] });
    const zip = await request(first.app).get('/api/export').buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    const second = loadApp();
    const imp = await request(second.app).post('/api/import').send({ base64: zip.body.toString('base64') });
    expect(imp.body).toMatchObject({ ok: true, medicines: 1, documents: 1 });
    const doc = readData(second.dataFile).documents[0];
    expect(fs.existsSync(path.join(path.dirname(second.dataFile), 'documents', 'p2', doc.id, doc.files[0].storedAs))).toBe(true);
  });

  it('rejects a zip that is not a Saúde backup', async () => {
    const { app } = loadApp();
    const res = await request(app).post('/api/import').send({ base64: Buffer.from('nope').toString('base64') });
    expect(res.status).toBe(400);
  });
});

describe('an edited backup cannot reach outside the data folder', () => {
  const doc = (over = {}, file = {}) => ({ id: 'd1', personId: 'p1', type: 'other', tags: [], uploadedAt: '2026-01-01T00:00:00.000Z', files: [{ name: 'a.pdf', mime: 'application/pdf', size: 1, storedAs: '1-a.pdf', ...file }], ...over });
  const backup = async (data) => {
    const zip = new JSZip();
    zip.file('data.json', JSON.stringify({ format: 'saude-backup', data: { medicines: [], ...data } }));
    return { base64: (await zip.generateAsync({ type: 'nodebuffer' })).toString('base64') };
  };

  it('refuses ids, file names and types that are not ours, and changes nothing', async () => {
    const { app } = loadApp();
    for (const documents of [
      [doc({}, { storedAs: '../../../../../../etc/passwd' })],
      [doc({}, { storedAs: '..' })],
      [doc({}, { storedAs: 'a\\b' })],
      [doc({}, { mime: 'text/html' })],
      [doc({ id: '../..' })],
      [doc({ id: undefined })],
      [doc({ personId: '..' })],
      [doc({ files: undefined })],
    ]) {
      const res = await request(app).post('/api/import').send(await backup({ documents }));
      expect(res.status, JSON.stringify(documents)).toBe(400);
    }
    expect((await request(app).post('/api/import').send(await backup({ medicines: [{ id: '../x' }] }))).status).toBe(400);
    expect((await request(app).get('/api/state')).body.data.documents).toEqual([]);
    await request(app).post('/api/import').send(await backup({ documents: [doc()] })).expect(200);
  });

  it('even data that got in some other way serves and purges only its own folder', async () => {
    const dataFile = makeTempDataFile({ documents: [doc({}, { storedAs: '../../../data.json' }), doc({ id: '../../keep', deletedAt: '2020-01-01T00:00:00.000Z' })] });
    const keep = path.join(path.dirname(dataFile), 'keep');
    fs.mkdirSync(keep);
    const { app } = loadApp({ dataFile });
    expect((await request(app).get('/api/documents/d1/files/0')).status).toBe(400);
    app.purgeTrash();
    expect(fs.existsSync(keep)).toBe(true);
  });
});

describe('safety', () => {
  it('refuses a website that re-points its own name at this machine', async () => {
    const { app } = loadApp();
    expect((await request(app).get('/api/state').set('Host', 'rebind.evil.example:8748')).status).toBe(403);
    expect((await request(app).get('/api/state').set('Host', 'localhost:5180')).status).toBe(200);
  });

  it('rejects browser requests from other origins', async () => {
    const { app } = loadApp();
    const res = await request(app).get('/api/state').set('Origin', 'http://evil.example');
    expect(res.status).toBe(403);
  });

  it('shrink guard refuses to drop most medicines at once but single deletes work', async () => {
    const data = { medicines: Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, status: 'none', photoIds: [] })) };
    const { app, store } = loadApp({ dataFile: makeTempDataFile(data) });
    await request(app).delete('/api/medicines/m0').expect(204);
    expect(() => store.update((d) => { d.medicines = []; })).toThrow(/more than half/);
  });

  it('keeps an unreadable data file aside instead of overwriting it', async () => {
    const file = makeTempDataFile('{not json');
    const { app } = loadApp({ dataFile: file });
    await request(app).get('/api/state').expect(200);
    const aside = fs.readdirSync(path.dirname(file)).find((f) => f.startsWith('data.json.corrupt-'));
    expect(aside).toBeDefined();
  });
});

describe('normalising Gemini output', () => {
  it('treats 0 as "no limit", not as a limit of 0 (Predsim came back with maxDays: 0)', async () => {
    const { normalizeMedicineInfo } = await import('../ai/schemas.js');
    const symptoms = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/symptoms.json'), 'utf8'));
    const symptomIds = (symptoms.symptoms ?? symptoms).map((x) => x.id);
    const raw = structuredClone(TYLENOL_INFO);
    raw.dosing = [{ population: 'adult', fixedUnits: 0, intervalMinHours: 6, intervalMaxHours: 0, maxUnitsPer24h: 0, maxMgPer24h: 0, maxDays: 0 }];
    const rule = normalizeMedicineInfo(raw, { symptomIds, personIds: ['p1', 'p2'] }).dosing[0];
    expect(rule).toMatchObject({ intervalMinHours: 6 });
    for (const k of ['fixedUnits', 'intervalMaxHours', 'maxUnitsPer24h', 'maxMgPer24h', 'maxDays']) expect(rule[k]).toBeUndefined();
  });
});
