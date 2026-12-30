// ---------- Roadmap: Goal -> SubGoal (nestable) -> Task ----------

export type Status = 'not-started' | 'in-progress' | 'completed';

// How much a goal/sub-goal matters — a label the user picks, shown as a badge.
// NOT the same thing as `Goal.priority`, which is the goal's position on its path.
export type Importance = 'low' | 'medium' | 'high' | 'urgent';

export interface Attachment {
  id: string;
  name: string;
  kind: 'link' | 'file';
  url?: string; // 'link' kind only — the external URL
  mimeType?: string; // 'file' kind only
  size?: number; // 'file' kind only, bytes
  fileId?: string; // 'file' kind only — the file on the sync server; absent = still only in one browser, see utils/attachmentStorage.ts
  addedAt: string;
}

// A named roadmap ("Work", "Sport", "Lifestyle"…). Goals are placed on exactly one path
// — or on none, in which case they're "unplaced". Paths are independent of each other.
export interface GoalPath {
  id: string;
  name: string;
  icon?: string; // optional emoji shown on the tab
  order: number; // position among the path tabs
  createdAt: string;
}

export interface Goal {
  id: string;
  title: string;
  description?: string;
  priority?: number; // position within its path; lower = earlier. NOT date-based. Set together with `pathId`.
  pathId?: string; // the GoalPath it's on. Both undefined = "unplaced": not on any path, shown in a
  // separate unordered section until the user explicitly adds it to one.
  tags?: string[];
  attachments?: Attachment[];
  dependsOn?: string[]; // ids of other goals (on any path) this one waits on — see utils/dependencies.ts
  pathOffset?: { fx: number; dy: number }; // where the user dragged it on its path: dx as a fraction of the map's width, dy in px, from the automatic spot
  importance?: Importance;
  statusOverride?: Status; // manual escape hatch — see utils/progress.ts
  targetDate?: string; // optional YYYY-MM-DD, informational only, never used for ordering
  icon?: string; // optional emoji shown on the node, like habits
  color?: string; // optional hex; roadmap visual falls back to the app's violet accent if unset
  createdAt: string;
  completedAt?: string;
}

// A hand-kept progress counter on a sub-goal: "150 of 300 pages", "4 of 17 steps", "50 of 100 %".
export interface Measure {
  done: number;
  total: number; // > 0
  unit?: string;
}

// Time spent on a sub-goal or a task, on a given day.
export interface TimeEntry {
  id: string;
  kind: 'subgoal' | 'task';
  targetId: string; // the SubGoal or Task id
  date: string; // YYYY-MM-DD, the day the time was spent (local)
  minutes: number; // > 0
  note?: string;
  createdAt: string;
}

export interface SubGoal {
  id: string;
  goalId: string; // the root Goal this sub-goal ultimately belongs to, however deep it is nested
  parentId?: string; // another SubGoal's id; undefined = a direct child of the Goal
  title: string;
  order: number; // manual position among its siblings (same goalId + parentId)
  description?: string;
  tags?: string[];
  importance?: Importance;
  dependsOn?: string[]; // ids of sibling sub-goals (same parent) that should be done first
  measure?: Measure; // optional counter — counts as one unit of progress, see utils/progress.ts
  flowOffset?: { dx: number; dy: number; o: 'h' | 'v' }; // where the user dragged it in its parent's flow, relative to the automatic spot
  statusOverride?: Status; // derived from tasks/children unless set — the only way to close an empty leaf
  targetDate?: string;
  icon?: string;
  color?: string;
  createdAt: string;
}

export interface Task {
  id: string;
  subGoalId: string;
  title: string;
  status: Status; // manually set — leaf node, nothing to derive it from
  dueDate?: string; // optional, informational only
  note?: string;
  createdAt: string;
  completedAt?: string;
}

// ---------- Habits (preserved, field-compatible with legacy tracker/data.json) ----------

export type HabitType = 'avoid' | 'do';

export interface Habit {
  id: string;
  name: string;
  type: HabitType;
  emoji: string;
  color: string; // hex, from a fixed 12-swatch picker
  created: string; // YYYY-MM-DD
  linkedGoalId?: string; // optional — a habit reinforces at most one ongoing Goal
}

export type LogStatus = 'success' | 'fail';
// [date: 'YYYY-MM-DD'][habitId] -> status; absent key = untracked
export type HabitLogs = Record<string, Record<string, LogStatus>>;

// ---------- Hobbies ----------

// active = doing it now; return = did it before, wants to go back; try = never done, wants to;
// past = tried it, no plans to go back.
export type HobbyStatus = 'active' | 'return' | 'try' | 'past';

export type HealthArea = 'strength' | 'cardio' | 'flexibility' | 'coordination' | 'mind';

export type Rating = 1 | 2 | 3 | 4 | 5;

export type ExperienceUnit = 'lesson' | 'session' | 'hour' | 'month' | 'year' | 'course';

/** What was already done of it: "10 lessons, 2024", "1 year, on and off". */
export interface HobbyExperience {
  id: string;
  amount: number; // > 0
  unit: ExperienceUnit;
  when?: string; // free text: "2024", "Sep 2026"
  note?: string;
}

/** Something that has to happen before the hobby can start: buy bikes, pass an exam. */
export interface HobbyBlocker {
  id: string;
  title: string;
  done: boolean;
  cost?: number; // BRL, one time
}

/** A fixed place in the week. */
export interface HobbySlot {
  id: string;
  day: number; // 0 = Sunday … 6 = Saturday (Date.getDay)
  time?: string; // HH:MM
  minutes: number; // > 0
}

export interface HobbyRhythm {
  times: number; // > 0
  per: 'week' | 'month';
  minutes: number; // one session, > 0
}

export interface Hobby {
  id: string;
  name: string;
  emoji: string;
  color: string; // hex
  status: HobbyStatus;
  wish: Rating; // how much the person wants it
  energy: number; // 0–100: the share of the person's hobby energy it takes (or would take)
  effort: Rating;
  cost: Rating; // how expensive it feels; `costs` are the real figures
  costs?: HobbyCost[]; // read through costsOf() (utils/hobbyCosts.ts)
  monthlyCost?: number; // BRL, from before `costs`: costsOf() turns it into one
  health: Partial<Record<HealthArea, 1 | 2 | 3>>; // how much it helps; absent = doesn't
  together: 'no' | 'could' | 'yes'; // with the partner: no / we could / that's the point of it
  rhythm: HobbyRhythm; // how often; `slots` replace it once there are any
  slots: HobbySlot[];
  experience: HobbyExperience[];
  blockers: HobbyBlocker[];
  level?: string; // "beginner"
  target?: string; // "pass the exam"
  notes?: string;
  linkedGoalId?: string; // a Goal on the roadmap
  school?: HobbySchool;
  startsOn?: string; // YYYY-MM-DD: when a return/try hobby is planned to start
  later?: boolean; // a return/try hobby put off: in the backlog, out of the ranking
  createdAt: string;
}

/** Where it is done: a school, a club, a gym, a program. */
export interface HobbySchool {
  name?: string;
  program?: string;
  link?: string;
  contact?: string;
}

/** Where a hobby stands in the plan. Derived (utils/hobbyPlan.ts), never stored. */
export type HobbyStage = 'later' | 'next' | 'planned' | 'now' | 'past';

export type CostEvery = 'once' | 'session' | 'month' | 'quarter' | 'half' | 'year';

/** What a hobby really costs: a gym fee, lessons paid one by one, a course. */
export interface HobbyCost {
  id: string;
  title: string;
  amount: number; // BRL each time, > 0
  every: CostEvery;
  firstOn: string; // YYYY-MM-DD: the first payment; its day is the day to pay by every time
  lastOn?: string; // YYYY-MM-DD: no payment after this month
  bill?: HobbyBill;
}

/** The recurring payment in Finança that pays this cost. Finança owns it; see root CLAUDE.md § Hobbies ↔ Finance. */
export interface HobbyBill {
  id: string; // SpendingTemplate id in Finança
  own: boolean; // made from here (changes here are sent there), or one that was already there (only read)
  categoryId?: string; // own only
  since?: string; // YYYY-MM it was added; Finança gets nothing for earlier months
  pending?: string; // stamp of the change Finança hasn't confirmed yet
  error?: string; // why Finança refused the last change
}

/** "Did it" — one per time it was really done. */
export interface HobbySession {
  id: string;
  hobbyId: string;
  date: string; // YYYY-MM-DD
  minutes?: number;
}

/** The room the person has for hobbies. Energy needs no limit of its own: it is always 100%. */
export interface HobbyLimits {
  weeklyHours?: number;
  monthlyBudget?: number; // BRL
}

export type PriorityFactor = 'wish' | 'health' | 'together' | 'ease' | 'cheap' | 'ready';
export type HobbyWeights = Record<PriorityFactor, number>; // 0 = ignore … 3 = matters most
