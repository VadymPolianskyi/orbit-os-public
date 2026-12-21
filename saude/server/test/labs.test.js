import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createRequire } from 'node:module';
import { loadApp, readData } from './loadApp.js';
import { makePdf, LAB_PAGE_1, LAB_PAGE_2 } from './makePdf.js';

const require = createRequire(import.meta.url);
const { parseLabReport, parseBounds, parseAge, parseNumber } = require('../labs/parseReport.js');
const { identify } = require('../labs/catalog.js');
const { pdfLines } = require('../labs/pdfText.js');

const byKey = (results) => Object.fromEntries(results.map((r) => [r.analyteKey, r]));
const pdfFile = (pages, name = 'laudo.pdf') => ({ name, mime: 'application/pdf', base64: makePdf(pages).toString('base64') });

describe('lab report parsing (no AI)', () => {
  const report = parseLabReport([LAB_PAGE_1, LAB_PAGE_2]);
  const r = byKey(report.results);

  it('reads the header: collection date, patient, requesting doctor', () => {
    expect(report.date).toBe('2026-08-12');
    expect(report.patient).toEqual({ name: 'FULANO DE TAL', birthDate: '1998-05-29', sex: 'male', age: 28 });
    expect(report.doctor).toBe('Ciclano Medico Exemplo');
  });

  it('parses pt-BR numbers: decimal comma, thousands dot', () => {
    expect(parseNumber('14,7')).toBe(14.7);
    expect(parseNumber('249.000')).toBe(249000);
    expect(parseNumber('1.023,5')).toBe(1023.5);
    expect(r.platelets).toMatchObject({ value: 249000, unit: '/µL', refLow: 150000, refHigh: 450000, flag: 'normal' });
  });

  it('flags values outside the printed range', () => {
    expect(r.rbc).toMatchObject({ value: 5.55, refLow: 4.5, refHigh: 5.5, flag: 'high' });
    expect(r.hemoglobin.flag).toBe('normal');
    expect(r.egfr).toMatchObject({ value: 89, refLow: 90, flag: 'low' });
  });

  it('treats a bound as inclusive: HDL 40 against "Superior a 40" is not low', () => {
    expect(r.hdl).toMatchObject({ value: 40, refLow: 40, flag: 'normal', refRange: 'Com jejum: Superior a 40 mg/dL' });
  });

  it('splits the leukocyte differential into absolute count and percentage', () => {
    expect(r.wbc).toMatchObject({ value: 4300, unit: '/µL', refLow: 4000, refHigh: 10000 });
    expect(r.neutrophils).toMatchObject({ value: 1819, unit: '/µL', refLow: 1800, refHigh: 7800 });
    expect(r['neutrophils-pct']).toMatchObject({ value: 42.3, unit: '%', refLow: 40, refHigh: 80 });
    expect(r['wbc-pct']).toBeUndefined();
  });

  it('joins a test name that wraps over several lines', () => {
    expect(r.ast).toMatchObject({ value: 28, unit: 'U/L', refLow: 13, refHigh: 39 });
    expect(r['igf-1']).toMatchObject({ value: 194, unit: 'ng/mL' });
  });

  it('picks the reference row for the patient’s age and sex', () => {
    expect(r['igf-1']).toMatchObject({ refLow: 84, refHigh: 259, refRange: '25 a 29 anos: 84 a 259' });
    expect(r.estradiol).toMatchObject({ refHigh: 31.5, flag: 'high' });
  });

  it('reads "Inferior a" ranges and unitless indices', () => {
    expect(r['psa-total']).toMatchObject({ value: 0.31, refHigh: 4, flag: 'normal' });
    expect(r['homa-ir']).toMatchObject({ value: 1.53, refHigh: 2.7, flag: 'normal' });
  });

  it('ignores notes, history tables and signatures', () => {
    expect(report.results.every((x) => !x.analyteKey.startsWith('x-'))).toBe(true);
    expect(r.estradiol.value).toBe(48.8); // not the 36,6 from "Histórico"
    expect(report.results).toHaveLength(13);
  });

  it('gives both IGF-1 names one key, so two reports make one trend line', () => {
    expect(identify('IGF-1 (Somatomedina C)').key).toBe('igf-1');
    expect(identify('IGF-1 (Fator de crescimento semelhante à insulina 1)').key).toBe('igf-1');
    expect(identify('Transaminase oxalacética - TGO (Aspartato amino transferase)').key).toBe('ast');
    expect(identify('Colesterol VLDL').key).toBe('vldl');
    expect(identify('Exame Raro Qualquer')).toMatchObject({ key: 'x-exame-raro-qualquer', known: false });
  });

  it('parses ranges and age bands', () => {
    expect(parseBounds('13,0 a 17,0 g/dL')).toEqual({ low: 13, high: 17 });
    expect(parseBounds('Inferior a 190 mg/dL')).toEqual({ high: 190 });
    expect(parseBounds('Superior ou igual a 19 anos')).toEqual({ low: 19 });
    expect(parseBounds('Até 129')).toEqual({ high: 129 });
    expect(parseAge('25 a 29 anos')[0]).toBe(25);
    expect(parseAge('25 a 29 anos')[1]).toBeGreaterThan(29.9);
    expect(parseAge('Superior a 18 anos')).toEqual([19, Infinity]);
  });

  it('returns null for text that is not a lab report', () => {
    expect(parseLabReport([['Receita médica', 'Dipirona 1 g, 1 comprimido a cada 6 horas', 'Dr. Exemplo']])).toBeNull();
  });

  it('extracts text lines from a PDF', async () => {
    const pages = await pdfLines(makePdf([['Hemoglobina 14,7 g/dL 13,0 a 17,0 g/dL', 'Segunda linha']]));
    expect(pages).toEqual([['Hemoglobina 14,7 g/dL 13,0 a 17,0 g/dL', 'Segunda linha']]);
  });
});

describe('lab PDF upload', () => {
  it('reads a lab PDF by code: no Gemini call, results and metadata filled in', async () => {
    const { app, dataFile, calls } = loadApp();
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [pdfFile([LAB_PAGE_1, LAB_PAGE_2])] }).expect(201);
    expect(body.aiState).toBeUndefined();
    expect(body).toMatchObject({ type: 'lab', date: '2026-08-12', doctor: 'Ciclano Medico Exemplo', title: 'Exames laboratoriais' });
    expect(body.ai.model).toBe('code:lab-pdf');
    expect(body.ai.labResults).toHaveLength(13);
    expect(body.ai.summary.pt).toMatch(/^13 resultados, 3 fora da referência: Hemácias ↑/);
    expect(calls).toHaveLength(0);
    expect(readData(dataFile).documents[0].ai.labResults).toHaveLength(13);
  });

  it('keeps fields the user typed at upload', async () => {
    const { app } = loadApp();
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', title: 'Check-up anual', files: [pdfFile([LAB_PAGE_1, LAB_PAGE_2])] }).expect(201);
    expect(body.title).toBe('Check-up anual');
    expect(body.date).toBe('2026-08-12');
  });

  it('files the report under the person it names and fills a missing birth year', async () => {
    const { app, dataFile } = loadApp();
    await request(app).patch('/api/people/p2').send({ name: 'Fulano' }).expect(200);
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [pdfFile([LAB_PAGE_1, LAB_PAGE_2])] }).expect(201);
    expect(body.personId).toBe('p2');
    const p2 = readData(dataFile).people.find((p) => p.id === 'p2');
    expect(p2.birthYear).toBe(1998);
    expect(p2.gender).toBe('female'); // already set: the report never overwrites it
  });

  it('falls back to Gemini for a PDF code cannot read', async () => {
    const { app } = loadApp();
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [pdfFile([['Receita médica', 'Uso contínuo']])] }).expect(201);
    expect(body.aiState).toBe('queued');
    expect(body.ai).toBeUndefined();
  });

  it('re-reads by code for free; {ai: true} forces Gemini', async () => {
    const { app } = loadApp();
    const { body } = await request(app).post('/api/documents').send({ personId: 'p1', files: [pdfFile([LAB_PAGE_1, LAB_PAGE_2])] }).expect(201);
    const again = await request(app).post(`/api/documents/${body.id}/read`).expect(200);
    expect(again.body.ai.model).toBe('code:lab-pdf');
    const forced = await request(app).post(`/api/documents/${body.id}/read`).send({ ai: true }).expect(202);
    expect(forced.body.aiState).toBe('queued');
  });
});
