import { format } from 'date-fns';
import { t, type TKey } from '../i18n';

import { adoptLegacyPlacedGoals } from './paths';
import { findDependencyCycle } from './dependencies';
import { checkHobbies, type HobbiesBackup } from './hobbyBackup';
import type { Attachment, Goal, GoalPath, Habit, HabitLogs, SubGoal, Task, TimeEntry } from '../types';

// Full backup of everything this app owns: both persisted Zustand stores
// (`goals-roadmap`, `goals-habits`) plus the file-attachment blobs that live
// outside localStorage in IndexedDB (`goals-attachments`, see attachmentFiles.ts),
// inlined as base64 so one JSON file round-trips the whole app.
//
// v1: first versioned format. The pre-v1 Settings export (no `version`, no
// `app`, no attachment bytes) is still accepted on import as "version 0" — it
// restores everything but file-attachment contents.
// v2: sub-goals can nest (`parentId`) and goals/sub-goals carry more fields
// (priority label, tags, …). v1 files still import unchanged — every new field
// is optional — but an older build must refuse a v2 file rather than flatten it.
// v2 also carries logged `timeEntries`, goal/sub-goal `dependsOn`, sub-goal `measure` counters and roadmap `paths` (and goals' `pathId`). A file without `paths` — v1, or
// v2 from before paths — has its already-placed goals adopted onto a "Main" path.
// v3: the hobbies. An older file has none, and importing it leaves the current ones alone.
export const EXPORT_VERSION = 3;
export const EXPORT_APP = 'goals-tracker';

export interface AttachmentFileData {
  id: string; // = Attachment.id, the IndexedDB key
  name: string;
  mimeType: string;
  size: number;
  data: string; // base64 of the raw bytes
}

/** Everything a backup restores — one field per persisted slice. */
export interface BackupSections {
  paths: GoalPath[];
  goals: Goal[];
  subGoals: SubGoal[];
  tasks: Task[];
  timeEntries: TimeEntry[];
  habits: Habit[];
  logs: HabitLogs;
  hobbies?: HobbiesBackup; // absent in files from before hobbies
  attachmentFiles: AttachmentFileData[];
}

export interface BackupPayload extends BackupSections {
  app: typeof EXPORT_APP;
  version: number;
  exportedAt: string;
}

export type ImportResult = { ok: true; data: BackupSections } | { ok: false; error: string };

// ── base64 ───────────────────────────────────────────────────────────────────

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000; // keep String.fromCharCode's argument list well under engine limits
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** Throws on malformed base64 (atob does). */
export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
export const isBase64 = (s: string) => BASE64_RE.test(s);

export async function blobToBase64(blob: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

export function base64ToBlob(b64: string, mimeType: string): Blob {
  return new Blob([base64ToBytes(b64) as BlobPart], { type: mimeType });
}

// ── Export ───────────────────────────────────────────────────────────────────

export const fileAttachmentsOf = (goals: Goal[]): Attachment[] =>
  goals.flatMap((g) => (g.attachments ?? []).filter((a) => a.kind === 'file'));

/**
 * Builds the payload. `getBlob` is injected (the real one reads IndexedDB) so
 * this stays testable without a browser. A file attachment whose blob is
 * missing is left out of `attachmentFiles` and counted in `missingFiles`.
 */
export async function buildBackupPayload(
  state: Omit<BackupSections, 'attachmentFiles'>,
  getBlob: (id: string) => Promise<Blob | undefined>,
  now = new Date()
): Promise<{ payload: BackupPayload; missingFiles: number }> {
  const attachmentFiles: AttachmentFileData[] = [];
  let missingFiles = 0;
  for (const a of fileAttachmentsOf(state.goals)) {
    const blob = await getBlob(a.id);
    if (!blob) {
      missingFiles++;
      continue;
    }
    attachmentFiles.push({
      id: a.id,
      name: a.name,
      mimeType: blob.type || a.mimeType || 'application/octet-stream',
      size: blob.size,
      data: await blobToBase64(blob),
    });
  }
  return {
    payload: {
      app: EXPORT_APP,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      paths: state.paths,
      goals: state.goals,
      subGoals: state.subGoals,
      tasks: state.tasks,
      timeEntries: state.timeEntries,
      habits: state.habits,
      logs: state.logs,
      hobbies: state.hobbies,
      attachmentFiles,
    },
    missingFiles,
  };
}

export const backupFileName = (now = new Date()) => `goals-backup-${format(now, 'yyyy-MM-dd')}.json`;

/**
 * Triggers the download. The anchor is attached to the DOM (some browsers
 * ignore clicks on detached anchors) and the object URL is revoked on a later
 * tick — revoking synchronously right after click() can cancel the download.
 */
export function downloadJSON(payload: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Import ───────────────────────────────────────────────────────────────────

/** Reads and JSON-parses a file; rejects with a user-facing message. */
export async function readImportFile(file: File): Promise<unknown> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error(t('backup.cantRead'));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(t('backup.notJson'));
  }
}

type FieldKind = 'string' | 'number' | 'status' | 'habitType' | 'attachmentKind' | 'timeKind';
type Shape = Record<string, FieldKind>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const STATUSES = ['not-started', 'in-progress', 'completed'];
const IMPORTANCES = ['low', 'medium', 'high', 'urgent'];

function fieldOk(value: unknown, kind: FieldKind): boolean {
  switch (kind) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'status': return typeof value === 'string' && STATUSES.includes(value);
    case 'habitType': return value === 'avoid' || value === 'do';
    case 'attachmentKind': return value === 'link' || value === 'file';
    case 'timeKind': return value === 'subgoal' || value === 'task';
  }
}

// Required fields only. Optional ones are type-checked separately where a
// wrong type would break a screen (priority/importance/statusOverride/tags/attachments).
const SHAPES = {
  paths: { label: 'backup.item.path' as TKey, shape: { id: 'string', name: 'string', order: 'number', createdAt: 'string' } },
  goals: { label: 'backup.item.goal' as TKey, shape: { id: 'string', title: 'string', createdAt: 'string' } },
  subGoals: { label: 'backup.item.subGoal' as TKey, shape: { id: 'string', goalId: 'string', title: 'string', order: 'number', createdAt: 'string' } },
  tasks: { label: 'backup.item.task' as TKey, shape: { id: 'string', subGoalId: 'string', title: 'string', status: 'status', createdAt: 'string' } },
  timeEntries: { label: 'backup.item.timeEntry' as TKey, shape: { id: 'string', kind: 'timeKind', targetId: 'string', date: 'string', minutes: 'number', createdAt: 'string' } },
  habits: { label: 'backup.item.habit' as TKey, shape: { id: 'string', name: 'string', type: 'habitType', emoji: 'string', color: 'string', created: 'string' } },
  attachmentFiles: { label: 'backup.item.attachmentFile' as TKey, shape: { id: 'string', name: 'string', mimeType: 'string', size: 'number', data: 'string' } },
} satisfies Record<string, { label: TKey; shape: Shape }>;

type ListKey = keyof typeof SHAPES;

/** 'Invalid file: …' in the person's language. */
const invalid = (reason: string) => t('backup.invalid', { reason });
const nth = (label: TKey, n: number) => t('backup.nth', { label: t(label), n });


function checkList(json: Record<string, unknown>, key: ListKey): string | null {
  const value = json[key];
  const { label, shape } = SHAPES[key];
  const labelText = t(label);
  if (!Array.isArray(value)) return invalid(t('backup.notList', { key }));
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!isObject(item)) return invalid(t('backup.malformed', { where: nth(label, i + 1) }));
    const bad = Object.keys(shape).find((f) => !fieldOk(item[f], (shape as Shape)[f]));
    if (bad) return invalid(t('backup.malformedField', { where: nth(label, i + 1), field: bad }));
    if (seen.has(item.id as string)) return invalid(t('backup.duplicateId', { label: labelText, id: String(item.id) }));
    seen.add(item.id as string);
  }
  return null;
}

// Optional fields goals and sub-goals share.
function checkNodeOptionals(n: Record<string, unknown>, where: string): string | null {
  if (n.importance !== undefined && !IMPORTANCES.includes(n.importance as string)) return invalid(t('backup.badField', { where, field: 'importance' }));
  if (n.statusOverride !== undefined && !fieldOk(n.statusOverride, 'status')) return invalid(t('backup.badField', { where, field: 'statusOverride' }));
  if (n.tags !== undefined && !(Array.isArray(n.tags) && n.tags.every((t) => typeof t === 'string'))) {
    return invalid(t('backup.badList', { where, field: 'tags' }));
  }
  return null;
}

function checkGoalOptionals(goals: Record<string, unknown>[]): string | null {
  for (let i = 0; i < goals.length; i++) {
    const g = goals[i];
    const where = nth('backup.item.goal', i + 1);
    if (g.priority !== undefined && !fieldOk(g.priority, 'number')) return invalid(t('backup.badField', { where, field: 'priority' }));
    if (g.pathId !== undefined && typeof g.pathId !== 'string') return invalid(t('backup.badField', { where, field: 'pathId' }));
    if (g.pathOffset !== undefined && !(isObject(g.pathOffset) && fieldOk(g.pathOffset.fx, 'number') && fieldOk(g.pathOffset.dy, 'number'))) {
      return invalid(t('backup.badField', { where, field: 'pathOffset' }));
    }
    if (g.dependsOn !== undefined && !(Array.isArray(g.dependsOn) && g.dependsOn.every((d) => typeof d === 'string'))) {
      return invalid(t('backup.badList', { where, field: 'dependsOn' }));
    }
    const shared = checkNodeOptionals(g, where);
    if (shared) return shared;
    if (g.attachments !== undefined) {
      if (!Array.isArray(g.attachments)) return invalid(t('backup.badList', { where, field: 'attachments' }));
      const badAtt = g.attachments.findIndex(
        (a) => !isObject(a) || !fieldOk(a.id, 'string') || !fieldOk(a.name, 'string') || !fieldOk(a.kind, 'attachmentKind')
      );
      if (badAtt >= 0) return invalid(t('backup.badAttachment', { where, n: badAtt + 1 }));
    }
  }
  return null;
}

function checkSubGoals(subGoals: SubGoal[], goalIds: Set<string>): string | null {
  const byId = new Map(subGoals.map((sg) => [sg.id, sg]));
  for (let i = 0; i < subGoals.length; i++) {
    const sg = subGoals[i];
    const where = nth('backup.item.subGoal', i + 1);
    if (!goalIds.has(sg.goalId)) return invalid(t('backup.subMissingGoal', { title: sg.title }));
    const shared = checkNodeOptionals(sg as unknown as Record<string, unknown>, where);
    if (shared) return shared;
    const m = (sg as unknown as Record<string, unknown>).measure;
    if (m !== undefined) {
      const ok =
        isObject(m) && fieldOk(m.done, 'number') && fieldOk(m.total, 'number') && (m.total as number) > 0 && (m.done as number) >= 0 && (m.unit === undefined || typeof m.unit === 'string');
      if (!ok) return invalid(t('backup.badField', { where, field: 'measure' }));
    }
    const fo = (sg as unknown as Record<string, unknown>).flowOffset;
    if (fo !== undefined && !(isObject(fo) && fieldOk(fo.dx, 'number') && fieldOk(fo.dy, 'number') && (fo.o === 'h' || fo.o === 'v'))) {
      return invalid(t('backup.badField', { where, field: 'flowOffset' }));
    }
    for (const dep of sg.dependsOn ?? []) {
      const target = byId.get(dep);
      if (!target) return invalid(t('backup.subMissingDep', { title: sg.title }));
      if (target.goalId !== sg.goalId || (target.parentId ?? null) !== (sg.parentId ?? null)) {
        return invalid(t('backup.subDepNotSibling', { title: sg.title }));
      }
    }
    if (sg.parentId === undefined) continue;
    const parent = byId.get(sg.parentId);
    if (!parent) return invalid(t('backup.subMissingParent', { title: sg.title }));
    if (parent.goalId !== sg.goalId) return invalid(t('backup.subOtherGoal', { title: sg.title }));
    // Walk up: reaching ourselves again means a loop, which would make the whole branch unreachable.
    const seen = new Set([sg.id]);
    for (let p: SubGoal | undefined = parent; p; p = p.parentId === undefined ? undefined : byId.get(p.parentId)) {
      if (seen.has(p.id)) return invalid(t('backup.subLoop', { title: sg.title }));
      seen.add(p.id);
    }
  }
  return null;
}

function isLogs(v: unknown): v is HabitLogs {
  return (
    isObject(v) &&
    Object.values(v).every(
      (day) => isObject(day) && Object.values(day).every((s) => s === 'success' || s === 'fail')
    )
  );
}

/**
 * Pure, strict check of a parsed backup file. Returns the typed sections, or a
 * user-facing error. Anything that fails leaves the current data untouched —
 * the caller only restores on `ok: true`.
 */
export function validateImport(json: unknown): ImportResult {
  if (!isObject(json)) return { ok: false, error: invalid(t('backup.notGoals')) };
  if (json.app !== undefined && json.app !== EXPORT_APP) {
    return { ok: false, error: invalid(t('backup.otherApp', { app: String(json.app) })) };
  }
  const missing = ['goals', 'subGoals', 'tasks', 'habits', 'logs'].filter((k) => !(k in json));
  if (missing.length > 0) {
    return { ok: false, error: invalid(t('backup.missingKeys', { keys: missing.map((k) => `"${k}"`).join(', ') })) };
  }
  if (json.version !== undefined && !(Number.isInteger(json.version) && (json.version as number) >= 1)) {
    return { ok: false, error: invalid(t('backup.badVersion', { version: String(json.version) })) };
  }
  if (typeof json.version === 'number' && json.version > EXPORT_VERSION) {
    return { ok: false, error: t('backup.unsupported', { version: json.version }) };
  }

  const withFiles = { ...json, paths: json.paths ?? [], timeEntries: json.timeEntries ?? [], attachmentFiles: json.attachmentFiles ?? [] };
  for (const key of Object.keys(SHAPES) as ListKey[]) {
    const error = checkList(withFiles, key);
    if (error) return { ok: false, error };
  }
  const rawGoals = json.goals as Goal[];
  const subGoals = json.subGoals as SubGoal[];
  const tasks = json.tasks as Task[];
  const attachmentFiles = withFiles.attachmentFiles as AttachmentFileData[];

  const optErr = checkGoalOptionals(rawGoals as unknown as Record<string, unknown>[]);
  if (optErr) return { ok: false, error: optErr };
  const pathIds = new Set((withFiles.paths as GoalPath[]).map((p) => p.id));
  const strayGoal = rawGoals.find((g) => g.pathId !== undefined && !pathIds.has(g.pathId));
  if (strayGoal) return { ok: false, error: invalid(t('backup.goalMissingPath', { title: strayGoal.title })) };
  const goalIdSet = new Set(rawGoals.map((g) => g.id));
  const dangling = rawGoals.find((g) => g.dependsOn?.some((d) => !goalIdSet.has(d)));
  if (dangling) return { ok: false, error: invalid(t('backup.goalMissingDep', { title: dangling.title })) };
  if (findDependencyCycle(rawGoals)) return { ok: false, error: invalid(t('backup.goalLoop')) };
  const { goals, paths } = adoptLegacyPlacedGoals(rawGoals, withFiles.paths as GoalPath[]);
  if (!isLogs(json.logs)) return { ok: false, error: invalid(t('backup.badLogs')) };

  const goalIds = new Set(goals.map((g) => g.id));
  const subGoalErr = checkSubGoals(subGoals, goalIds);
  if (subGoalErr) return { ok: false, error: subGoalErr };
  if (findDependencyCycle(subGoals)) return { ok: false, error: invalid(t('backup.subGoalLoop')) };
  const subIds = new Set(subGoals.map((sg) => sg.id));
  const orphanTask = tasks.find((t) => !subIds.has(t.subGoalId));
  if (orphanTask) return { ok: false, error: invalid(t('backup.taskMissingSub', { title: orphanTask.title })) };

  const timeEntries = withFiles.timeEntries as TimeEntry[];
  const taskIds = new Set(tasks.map((t) => t.id));
  for (const e of timeEntries) {
    if (!(e.minutes > 0)) return { ok: false, error: invalid(t('backup.timeEmpty')) };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return { ok: false, error: invalid(t('backup.timeBadDate', { date: e.date })) };
    if (!(e.kind === 'task' ? taskIds : subIds).has(e.targetId)) return { ok: false, error: invalid(t('backup.timeOrphan')) };
  }

  const fileAttIds = new Set(fileAttachmentsOf(goals).map((a) => a.id));
  for (const f of attachmentFiles) {
    if (!fileAttIds.has(f.id)) return { ok: false, error: invalid(t('backup.fileUnreferenced', { name: f.name })) };
    if (!isBase64(f.data)) return { ok: false, error: invalid(t('backup.fileCorrupt', { name: f.name })) };
  }

  const hobbiesErr = json.hobbies === undefined ? null : checkHobbies(json.hobbies);
  if (hobbiesErr) return { ok: false, error: hobbiesErr };
  const hobbies = json.hobbies as HobbiesBackup | undefined;

  return {
    ok: true,
    data: { paths, goals, subGoals, tasks, timeEntries, habits: json.habits as Habit[], logs: json.logs, hobbies, attachmentFiles },
  };
}

/** Confirmation text: exactly what the import is about to replace current data with. */
export function describeImport(data: BackupSections): string {
  const fileRefs = fileAttachmentsOf(data.goals).length;
  const withoutBytes = fileRefs - data.attachmentFiles.length;
  const parts = [
    t('backup.count.path', { count: data.paths.length }),
    t('backup.count.goal', { count: data.goals.length }),
    t('backup.count.subGoal', { count: data.subGoals.length }),
    t('backup.count.task', { count: data.tasks.length }),
    t('backup.count.timeEntry', { count: data.timeEntries.length }),
    t('backup.count.habit', { count: data.habits.length }),
    t('backup.count.trackedDay', { count: Object.keys(data.logs).length }),
    ...(data.hobbies ? [t('backup.count.hobby', { count: data.hobbies.hobbies.length })] : []),
    t('backup.count.attachedFile', { count: data.attachmentFiles.length }),
  ];
  let text = t('backup.overwrite', { parts: parts.join(', ') });
  if (!data.hobbies) text += ` ${t('backup.noHobbies')}`;
  if (withoutBytes > 0) text += ` ${t('backup.noBytes', { count: withoutBytes })}`;
  return `${text} ${t('backup.cantUndo')}`;
}
