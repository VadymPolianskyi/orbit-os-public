import { describe, expect, it } from 'vitest';
import { housePlan, houseYears, looksLikeHouse, partState, suggestHouse } from './houseSelectors';
import { ymIndex } from './projectSelectors';
import type { HousePartRow, Project, ProjectStage } from '../types/projects';

const stage = (id: string, name: string, start?: string, end?: string, costs: string[] = [], patch: Partial<ProjectStage> = {}): ProjectStage => ({
  id, name, start, end, status: 'planned', notes: [], lists: [], links: [], files: [],
  costs: costs.map((c, i) => ({ id: `${id}-${i}`, name: c, estimate: 100_00, payments: [] })), ...patch,
});
const plan = (stages: ProjectStage[], house?: HousePartRow[]): Project => ({
  id: 'p', name: 'House', color: '#2563eb', createdAt: '2027-01-01', sources: [], notes: [], lists: [], links: [], files: [], stages, house,
});
const links = (p: Project) => Object.fromEntries(suggestHouse(p).map((r) => [r.id, r.stageId]));

describe('suggestHouse', () => {
  it('finds several parts in one stage from its costs, in Portuguese', () => {
    const p = plan([
      stage('pre', 'Viabilidade do lote', '2027-01', '2027-06', ['Topografia', 'Sondagem']),
      stage('proj', 'Arquitetura e engenharia', '2028-01', '2028-06', ['Estrutura, fundações e cobertura', 'Projeto elétrico', 'Água e esgoto']),
      stage('lic', 'Aprovações e cotações', '2028-07', '2028-12'),
      stage('base', 'Canteiro e fundação', '2029-01', '2029-02', ['Abrigo de materiais', 'Concreto da fundação']),
      stage('casca', 'Estrutura e casa fechada', '2029-03', '2029-05', ['Alvenaria', 'Telhas cerâmicas', 'Calhas', 'Porta de entrada', 'Janela da sala', 'Pilares da varanda']),
      stage('inst', 'Instalações e acesso', '2029-04', '2029-06', ['Tubos de esgoto', 'Cabos']),
      stage('fim', 'Acabamento e entrega', '2029-06', '2030-01', ['Pintura de paredes', 'Churrasqueira', 'Piso da varanda', 'Splits inverter']),
      stage('cerca', 'Fechamento seguro', '2030-02', '2030-03', ['Portão de correr']),
      stage('mov', 'Mobiliário e jardim', '2030-04', '2030-12', ['Sofá', 'Grama']),
      stage('abr', 'Abrigo e oficina', '2031-01', '2031-12', ['Telhas', 'Janela da oficina'], { description: 'Reservar espaço para uma piscina futura' }),
    ]);
    expect(links(p)).toEqual({
      land: 'pre', design: 'proj', permits: 'lic', site: 'base', foundation: 'base', structure: 'casca', walls: 'casca', roof: 'casca', windows: 'casca',
      utilities: 'inst', driveway: 'inst', climate: 'fim', veranda: 'fim', finish: 'fim', fence: 'cerca', furniture: 'mov', garden: 'mov', carport: 'abr',
    });
    expect(looksLikeHouse(p)).toBe(true);
  });

  it('puts a part nobody names with the one it is done with; a trip is no house', () => {
    const p = plan([stage('a', 'Foundation'), stage('b', 'Walls'), stage('c', 'Finishing')]);
    expect(links(p)).toEqual({ site: 'a', foundation: 'a', structure: 'b', walls: 'b', finish: 'c', windows: 'c', utilities: 'c' });
    expect(looksLikeHouse(plan([stage('a', 'Flights'), stage('b', 'Hotels'), stage('c', 'Visas')]))).toBe(false);
  });
});

describe('what stands when', () => {
  const rows: HousePartRow[] = [{ id: 'walls', stageId: 's' }, { id: 'structure', stageId: 's' }, { id: 'roof', stageId: 's' }];
  const at = (p: Project, now: string, ym: string) => Object.fromEntries(housePlan(p, now).map((x) => [x.part, partState(x, ymIndex(ym))]));

  it('parts of a stage begin one after another and are ready when it ends', () => {
    const p = plan([stage('s', 'Shell', '2029-08', '2029-10')], rows);
    expect(at(p, '2027-01', '2029-07')).toEqual({ structure: 'none', walls: 'none', roof: 'none' });
    expect(at(p, '2027-01', '2029-08')).toEqual({ structure: 'building', walls: 'none', roof: 'none' });
    expect(at(p, '2027-01', '2029-09')).toEqual({ structure: 'building', walls: 'building', roof: 'none' });
    expect(at(p, '2027-01', '2029-10')).toEqual({ structure: 'ready', walls: 'ready', roof: 'ready' });
  });

  it('an unfinished stage is never ready today, however late; a done one is, even ahead of time', () => {
    const late = plan([stage('s', 'Shell', '2027-01', '2027-03', [], { status: 'doing' })], rows);
    expect(Object.values(at(late, '2027-06', '2027-06'))).toEqual(['building', 'building', 'building']);
    expect(Object.values(at(late, '2027-06', '2027-07'))).toEqual(['ready', 'ready', 'ready']);
    const early = plan([stage('s', 'Shell', '2027-08', '2027-10', [], { status: 'done' })], rows);
    expect(Object.values(at(early, '2027-06', '2027-06'))).toEqual(['ready', 'ready', 'ready']);
  });

  it('groups parts and money by year; undated parts and deleted stages stay out', () => {
    const p = plan(
      [stage('a', 'Shell', '2029-11', '2030-01', ['Bricks']), stage('b', 'Garden'), stage('c', 'Fence', '2032-02', '2032-02')],
      [{ id: 'walls', stageId: 'a' }, { id: 'garden', stageId: 'b' }, { id: 'fence', stageId: 'c' }, { id: 'pool', stageId: 'gone' }]
    );
    const { years, undated, to } = houseYears(p, '2027-01');
    expect(years.map((y) => [y.year, y.ready.map((x) => x.part), y.building.map((x) => x.part)])).toEqual([
      [2029, [], ['walls']], [2030, ['walls'], []], [2031, [], []], [2032, ['fence'], []],
    ]);
    expect(years.reduce((s, y) => s + y.money, 0)).toBe(100_00);
    expect(undated.map((x) => x.part)).toEqual(['garden']);
    expect(to).toBe(ymIndex('2032-02'));
  });
});
