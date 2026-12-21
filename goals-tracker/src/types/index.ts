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
  size?: number; // 'file' kind only, bytes — the blob itself lives in IndexedDB, see utils/attachmentFiles.ts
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
