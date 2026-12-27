import { HOUSE_PARTS, type HousePart, type HousePartRow, type Project, type ProjectStage, type Ym } from '../types/projects';
import { moneyByMonth, ymFromIndex, ymIndex } from './projectSelectors';

// The house drawing of a big plan (components/projects/HouseCard.tsx): which stage builds each
// part, and what stands in any month.

// ── Suggesting the links ──

/** Tested against lower-case text without accents, in Portuguese and English. */
const WORDS: Record<HousePart, { name: RegExp; cost: RegExp }> = {
  land: { name: /\b(terreno|lote|viabilidade|land|plot)\b/, cost: /topograf|sondagem|certid|matricula|\bsurvey|\bsoil/ },
  design: { name: /arquitet|engenharia|projeto|architect|engineering|\bdesign/, cost: /projeto|arquitet|architect|\bdesign/ },
  permits: { name: /aprovac|alvara|licenc|permit|approval/, cost: /licenc|alvara|averbac|permit/ },
  site: { name: /canteiro|terrapl|preparacao do terreno|earthwork|site prep/, cost: /terrapl|compacta|\bplato\b|rocada|transporte de terra|earthwork/ },
  foundation: { name: /fundac|alicerce|foundation/, cost: /fundac|baldrame|sapata|\bradier|foundation|footing/ },
  structure: { name: /\bestrutura|structure|framing/, cost: /\bpilar|\bviga|\blaje|escoramento|\bbeam|\bcolumn|\bslab/ },
  walls: { name: /parede|alvenaria|\bwalls?\b|masonry/, cost: /alvenaria|\bblocos?\b|tijolo|reboco|chapisco|brick|masonry/ },
  roof: { name: /telhado|cobertura|\broof/, cost: /telha|cumeeira|\brufos?\b|\bcalhas?\b|\broof|gutter/ },
  windows: { name: /esquadria|janela|\bportas?\b|window|\bdoors?\b/, cost: /esquadria|janela|\bportas?\b|\bbrise|window|\bdoors?\b/ },
  utilities: { name: /hidraulic|eletric|instalac|infraestrutura|plumbing|electric|utilit/, cost: /hidraulic|eletric|esgoto|\bagua\b|\bcabos?\b|disjuntor|plumbing|electric|sewage|wiring/ },
  climate: { name: /climatiz|ar.condicionado|air.condition/, cost: /\bsplits?\b|climatiz|ar.condicionado|air.condition/ },
  veranda: { name: /varanda|churrasqueira|gourmet|\bdeck\b|veranda|porch|barbecue/, cost: /varanda|churrasqueira|gourmet|\bdeck\b|veranda|porch|barbecue/ },
  finish: { name: /acabament|pintura|revestiment|finishing|\bpaint/, cost: /pintura|\btinta|revestiment|rejunte|\bpisos?\b|\bpaint|\btiles?\b|flooring/ },
  driveway: { name: /\bacessos?\b|calcada|paviment|driveway|paving/, cost: /preparo de acesso|\bvagas\b|paviment|driveway|paving/ },
  fence: { name: /\bcercas?\b|\bmuros?\b|\bfechamento|portao|portoes|\bfenc|\bgates?\b/, cost: /\bcercas?\b|\bmuros?\b|portao|portoes|\btela soldada|\bfenc|\bgates?\b/ },
  furniture: { name: /mobilia|\bmoveis|mudanca|furnitur|moving in/, cost: /\bsofa|\bcamas?\b|geladeira|\barmario|furnitur|fridge|\bbeds?\b/ },
  garden: { name: /jardim|paisag|area externa|garden|landscap|outdoor/, cost: /\bgrama|\barvore|arbusto|jardim|paisag|garden|\blawn|\btrees?\b/ },
  carport: { name: /garagem|\babrigo|oficina|carport|garage|workshop/, cost: /garagem|oficina|carport|garage|workshop/ },
  pool: { name: /piscina|\bpool\b/, cost: /piscina|\bpool\b/ },
};
/** A part no stage names is normally done together with this one. */
const TOGETHER: Partial<Record<HousePart, HousePart>> = {
  site: 'foundation', structure: 'walls', walls: 'structure', roof: 'structure', windows: 'finish', utilities: 'finish',
};
const NAME_WEIGHT = 10;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Links each part to the stage that most looks like it builds it: a stage named after the part
 * weighs most, then how many of its costs are about it. Descriptions and checklists are left out:
 * they often mention what is NOT being built ("keep room for a pool").
 */
export function suggestHouse(p: Project): HousePartRow[] {
  const stages = p.stages.map((s) => ({ id: s.id, name: plain(s.name), costs: s.costs.map((c) => plain(c.name)) }));
  const found = new Map<HousePart, string>();
  for (const part of HOUSE_PARTS) {
    let best = 0;
    for (const s of stages) {
      const score = (WORDS[part].name.test(s.name) ? NAME_WEIGHT : 0) + s.costs.filter((c) => WORDS[part].cost.test(c)).length;
      if (score > best) {
        best = score;
        found.set(part, s.id);
      }
    }
  }
  const named = new Map(found);
  for (const part of HOUSE_PARTS) {
    const other = TOGETHER[part] && named.get(TOGETHER[part]!);
    if (!found.has(part) && other) found.set(part, other);
  }
  return HOUSE_PARTS.filter((x) => found.has(x)).map((id) => ({ id, stageId: found.get(id)! }));
}

const BODY: HousePart[] = ['foundation', 'structure', 'walls', 'roof', 'finish'];
/** Worth offering the drawing: at least three stages or costs of an actual building. */
export const looksLikeHouse = (p: Project) => suggestHouse(p).filter((r) => BODY.includes(r.id)).length >= 3;

// ── What stands when ──

export interface PartPlan {
  part: HousePart;
  stage: ProjectStage;
  /** Month index (ymIndex) work on it begins; undefined without a date. */
  from?: number;
  /** Month index in which it is ready. */
  ready?: number;
}

/**
 * When each linked part is built, in building order. A part is ready when its stage ends; the
 * parts of one stage begin one after another over its months. What actually happened wins over
 * the plan: a stage marked done is ready by now, and an unfinished one can't be ready before
 * next month, however long ago it should have ended.
 */
export function housePlan(p: Project, now: Ym): PartPlan[] {
  const nowI = ymIndex(now);
  const rows = new Map((p.house ?? []).map((r) => [r.id, r.stageId]));
  const linked = HOUSE_PARTS.flatMap((part) => {
    const stage = p.stages.find((s) => s.id === rows.get(part));
    return stage ? [{ part, stage }] : [];
  });
  return linked.map(({ part, stage }) => {
    const done = stage.status === 'done';
    if (!stage.start || !stage.end) return { part, stage, ...(done ? { from: nowI, ready: nowI } : {}) };
    const start = ymIndex(stage.start);
    const end = ymIndex(stage.end);
    const ready = done ? Math.min(end, nowI) : Math.max(end, nowI + 1);
    const mine = linked.filter((x) => x.stage.id === stage.id);
    const offset = Math.floor((mine.findIndex((x) => x.part === part) * (end - start + 1)) / mine.length);
    let from = start + offset;
    if (stage.status === 'planned') from = Math.max(from, nowI);
    else if (stage.status === 'doing' && start > nowI) from = nowI + offset;
    return { part, stage, from: Math.min(from, ready), ready };
  });
}

export type PartState = 'none' | 'building' | 'ready';
export function partState(x: PartPlan, at: number): PartState {
  if (x.ready !== undefined && at >= x.ready) return 'ready';
  return x.from !== undefined && at >= x.from ? 'building' : 'none';
}

export interface HouseYear {
  year: number;
  /** Parts that become ready in it. */
  ready: PartPlan[];
  /** Parts worked on in it but ready only later. */
  building: PartPlan[];
  /** Paid + to pay in the year, whole plan, in centavos. */
  money: number;
}

/** One entry per year from the first work (or today) to the last part, and the parts without a date. */
export function houseYears(p: Project, now: Ym): { years: HouseYear[]; undated: PartPlan[]; from: number; to: number } {
  const parts = housePlan(p, now);
  const dated = parts.filter((x) => x.ready !== undefined);
  const nowI = ymIndex(now);
  const from = Math.min(nowI, ...dated.map((x) => x.from!));
  const to = Math.max(nowI, ...dated.map((x) => x.ready!));
  const { months } = moneyByMonth(p, now);
  const yearOf = (i: number) => Number(ymFromIndex(i).slice(0, 4));
  const first = Math.min(...dated.map((x) => yearOf(x.from!)));
  const years = !dated.length ? [] : Array.from({ length: yearOf(to) - first + 1 }, (_, k) => first + k).map((year) => ({
    year,
    ready: dated.filter((x) => yearOf(x.ready!) === year),
    building: dated.filter((x) => yearOf(x.from!) <= year && yearOf(x.ready!) > year),
    money: [...months.values()].filter((m) => m.ym.startsWith(`${year}-`)).reduce((s, m) => s + m.paid + m.toPay, 0),
  }));
  return { years, undated: parts.filter((x) => x.ready === undefined), from, to };
}
