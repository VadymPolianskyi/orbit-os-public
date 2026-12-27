// Big plans ("build a house"): stages over months or years, with their own costs and payments.
// Deliberately separate from the budget: nothing here is ever counted in Orçamento or Resto.
// Every list holds rows with an `id`, so the sync merge works row by row at every depth.
// mcp-server/financeProjects.js writes the same shapes: keep both in step.

/** 'YYYY-MM' */
export type Ym = string;

export interface ProjectNote {
  id: string;
  title?: string;
  text: string;
  /** YYYY-MM-DD */
  createdAt: string;
  addedBy?: string;
}

export interface ProjectListItem {
  id: string;
  text: string;
  done?: boolean;
  /** YYYY-MM-DD */
  due?: string;
}

export interface ProjectList {
  id: string;
  name: string;
  /** 'check': items are ticked and count as progress. 'plain': a simple bullet list. */
  kind: 'check' | 'plain';
  items: ProjectListItem[];
}

export interface ProjectLink {
  id: string;
  url: string;
  title: string;
}

/** The bytes live in sync-server (/__sync/files/finance/<id>); only this row is in the document. */
export interface ProjectFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  caption?: string;
  /** YYYY-MM-DD */
  createdAt: string;
  addedBy?: string;
}

/** What both a whole plan and each of its stages can carry. */
export interface ProjectContent {
  notes: ProjectNote[];
  lists: ProjectList[];
  links: ProjectLink[];
  files: ProjectFile[];
}

/** Where the money comes from: savings, salary, a loan, a sale… */
export interface ProjectSource {
  id: string;
  name: string;
  /** How much it can give, in centavos. */
  amount?: number;
  note?: string;
}

export interface ProjectPayment {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** centavos */
  amount: number;
  sourceId?: string;
  note?: string;
}

export interface ProjectCost {
  id: string;
  name: string;
  /** centavos */
  estimate: number;
  /** When it is expected to be paid; without it, spread over the stage's months. */
  month?: Ym;
  /** Where it is bought or who is paid: a shop, a supplier, a contractor. */
  place?: string;
  sourceId?: string;
  note?: string;
  payments: ProjectPayment[];
  /** Fully paid even if it came out under the estimate. */
  settled?: boolean;
}

export type StageStatus = 'planned' | 'doing' | 'done';

export interface ProjectStage extends ProjectContent {
  id: string;
  name: string;
  /** Both or neither; without them the stage has no date yet. */
  start?: Ym;
  end?: Ym;
  status: StageStatus;
  description?: string;
  costs: ProjectCost[];
}

/** The parts the house drawing knows, in the order a house is built. */
export const HOUSE_PARTS = [
  'land', 'design', 'permits', 'site', 'foundation', 'structure', 'walls', 'roof', 'windows', 'utilities',
  'climate', 'veranda', 'finish', 'driveway', 'fence', 'furniture', 'garden', 'carport', 'pool',
] as const;
export type HousePart = (typeof HOUSE_PARTS)[number];

/** Which stage builds a part. The part is the row's id, so there is one row per part. */
export interface HousePartRow {
  id: HousePart;
  stageId: string;
}

export interface Project extends ProjectContent {
  id: string;
  name: string;
  color: string;
  icon?: string;
  description?: string;
  /** The most the whole plan may cost, in centavos. */
  budget?: number;
  /** Extra kept for surprises, as a percentage of the estimates. */
  reservePct?: number;
  coverFileId?: string;
  archived?: boolean;
  /** YYYY-MM-DD */
  createdAt: string;
  sources: ProjectSource[];
  stages: ProjectStage[];
  /** Set when the plan shows the house drawing. A row whose stage was deleted is ignored. */
  house?: HousePartRow[];
}
