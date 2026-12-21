import { describe, expect, it } from 'vitest';
import { loadApp } from './loadApp.js';

const { dedupeAcrossSources } = loadApp().app;
const ev = (id, title, startDate, extra = {}) => ({ id, title, startDate, source: 'gemini-search', url: `https://x.com/${id}`, ...extra });

// Pairs taken from a real facet research run for Florianópolis.
describe('dedupeAcrossSources', () => {
  it('merges the same event worded differently by two facets on the same day', () => {
    const out = dedupeAcrossSources([
      ev('a', 'La Serva Padrona - Camerata Florianópolis', '2026-09-25T22:00:00Z'),
      ev('b', 'Camerata Florianópolis apresenta "La Serva Padrona", de Pergolesi', '2026-09-25T23:00:00Z'),
      ev('c', 'Fenaostra 2026 – 24ª Festa Nacional da Ostra e da Cultura Manezinha', '2026-10-06T12:00:00Z'),
      ev('d', '24ª Fenaostra – Festa Nacional da Ostra e da Cultura Manezinha', '2026-10-06T12:00:00Z'),
    ]);
    expect(out.map((e) => e.id)).toEqual(['a', 'c']);
  });

  it('keeps distinct events that only share a generic word, or fall on different days', () => {
    const out = dedupeAcrossSources([
      ev('a', 'Exposição Interativa "Hassis Brincante"', '2026-09-23T12:00:00Z'),
      ev('b', 'Exposição "Entre o Instante e a Eternidade" (Hassis 100 Anos)', '2026-09-23T12:00:00Z'),
      ev('c', 'Copa Santa Catarina: Figueirense x Hercílio Luz', '2026-10-11T12:00:00Z'),
      ev('d', 'Copa Santa Catarina: Figueirense x Joinville', '2026-10-25T12:00:00Z'),
    ]);
    expect(out).toHaveLength(4);
  });

  it('prefers the copy with a real page link over a Google-search fallback', () => {
    const out = dedupeAcrossSources([
      ev('a', 'Sexta Jazz no Jurerê OPEN', '2026-09-25T22:00:00Z', { url: 'https://www.google.com/search?q=sexta+jazz' }),
      ev('b', 'Sexta Jazz - Jurerê OPEN', '2026-09-25T22:00:00Z'),
    ]);
    expect(out.map((e) => e.id)).toEqual(['b']);
  });

  it('only merges undated events on an exact title match', () => {
    const out = dedupeAcrossSources([
      ev('a', 'Trilha Guiada ao Morro da Coroa', null),
      ev('b', 'Trilha Guiada ao Morro da Coroa e Lagoinha do Leste', null),
      ev('c', 'Trilha Guiada ao Morro da Coroa', null),
    ]);
    expect(out.map((e) => e.id)).toEqual(['a', 'b']);
  });

  // Real run, 2026-11-26: one Shakira Réveillon in Balneário Camboriú came back
  // three times. Two were 2026-12-31 in UTC, one 2027-01-01T00:00Z — still
  // 21:00 on 31/12 in Brazil — and one was worded completely differently.
  it('merges the same Réveillon reported on different UTC days and in different words', () => {
    const bc = { city: 'Balneário Camboriú', uf: 'SC' };
    const out = dedupeAcrossSources([
      ev('a', 'Shakira no Réveillon de Balneário Camboriú (Verão Atmosphere)', '2026-12-31T19:00:00.000Z', { ...bc, venue: 'Praia Central (Pontal Norte)' }),
      ev('b', 'Réveillon 2026/2027: Show de Shakira e Queima de Fogos na Praia Central', '2026-12-31T23:00:00.000Z', { ...bc, venue: 'Praia Central (Pontal Norte / Avenida Atlântica)' }),
      ev('c', 'Shakira – Réveillon de Balneário Camboriú', '2027-01-01T00:00:00.000Z', { ...bc, venue: 'Praia Central - Pontal Norte' }),
      ev('d', 'Réveillon The Forest com Marcos & Belutti', '2027-01-01T00:00:00.000Z', { ...bc, city: 'Camboriú', venue: 'The Forest Convention Center' }),
    ]);
    expect(out).toHaveLength(2);
    expect(out.map((e) => e.id)).toContain('d');
  });

  it('keeps a photo from a merged copy when the winning copy has none', () => {
    const out = dedupeAcrossSources([
      ev('a', 'Sexta Jazz no Jurerê OPEN', '2026-09-25T22:00:00Z', { description: 'longer description wins' }),
      ev('b', 'Sexta Jazz - Jurerê OPEN', '2026-09-25T22:00:00Z', { imageUrl: 'https://img/jazz.jpg', imageSource: 'event' }),
    ]);
    expect(out).toEqual([expect.objectContaining({ id: 'a', imageUrl: 'https://img/jazz.jpg', imageSource: 'event' })]);
  });

  // Same real run: a shorter and a longer wording of one show at one venue.
  it('merges a show listed once by its name and once by the artist', () => {
    const cic = { city: 'Florianópolis', venue: 'Teatro Ademir Rosa (CIC)' };
    const park = { city: 'Balneário Camboriú', venue: 'Music Park BC' };
    const out = dedupeAcrossSources([
      ev('a', 'Ilha em Movimento – Studio de Dança Maria Morena', '2026-12-06T20:00:00.000Z', cic),
      ev('b', "Espetáculo de Dança 'Ilha em Movimento'", '2026-12-06T20:00:00.000Z', cic),
      ev('c', 'Turnê Pitty no Music Park BC', '2026-12-29T00:00:00.000Z', park),
      ev('d', 'Pitty – Nova Turnê Nacional', '2026-12-29T00:00:00.000Z', park),
    ]);
    expect(out).toHaveLength(2);
  });

  it('merges the same title reported either side of midnight', () => {
    const out = dedupeAcrossSources([
      ev('a', 'Virada Cultural na Beira-Mar', '2026-12-31T23:30:00.000Z'),
      ev('b', 'Virada Cultural - Beira-Mar', '2027-01-01T03:00:00.000Z'),
    ]);
    expect(out).toHaveLength(1);
  });

  it('keeps different acts at the same venue on the same night, and the same show on consecutive nights', () => {
    const porao = { city: 'Balneário Camboriú', venue: 'Porão Comedy Club BC' };
    const mhsc = { city: 'Florianópolis', venue: 'Museu Histórico de Santa Catarina' };
    const stadium = { city: 'Florianópolis', venue: 'Estádio Orlando Scarpelli' };
    const out = dedupeAcrossSources([
      ev('a', 'Cia. Mequetrefes no Porão Comedy BC', '2026-11-29T22:30:00.000Z', porao),
      ev('b', 'Praia & Piada no Porão Comedy BC', '2026-11-29T23:30:00.000Z', porao),
      ev('c', 'Exposição Interativa "Hassis Brincante"', '2026-09-23T12:00:00Z', mhsc),
      ev('d', 'Exposição "Entre o Instante e a Eternidade" (Hassis 100 Anos)', '2026-09-23T12:00:00Z', mhsc),
      ev('e', 'Copa Santa Catarina: Figueirense x Hercílio Luz', '2026-10-11T18:00:00Z', stadium),
      ev('f', 'Copa Santa Catarina: Figueirense x Joinville', '2026-10-11T22:00:00Z', stadium),
      ev('i', 'Candlelight: Clássicos de Natal à Luz de Velas', '2026-12-19T22:00:00.000Z', { city: 'Florianópolis', venue: 'Teatro Dionísio' }),
      ev('j', 'Candlelight: Os Clássicos do Rock à Luz de Velas', '2026-12-20T00:00:00.000Z', { city: 'Florianópolis', venue: 'Teatro Dionísio' }),
      ev('g', 'Sexta Jazz no Jurerê', '2026-10-09T23:00:00Z'),
      ev('h', 'Sexta Jazz no Jurerê', '2026-10-10T23:00:00Z'),
    ]);
    expect(out).toHaveLength(10);
  });
});
