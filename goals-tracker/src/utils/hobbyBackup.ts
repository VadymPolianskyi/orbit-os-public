import { HEALTH_AREAS, HOBBY_STATUSES, PRIORITY_FACTORS } from './hobbies';
import { COST_EVERY } from './hobbyCosts';
import { t } from '../i18n';
import type { Hobby, HobbyLimits, HobbySession, HobbyWeights } from '../types';

// The hobbies' part of a backup file: what it holds, and the strict check before restoring it.

export interface HobbiesBackup {
  hobbies: Hobby[];
  sessions: HobbySession[];
  limits: HobbyLimits;
  weights: HobbyWeights;
}

type Obj = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const pos: Check = (v) => num(v) && (v as number) > 0;
const rating: Check = (v) => [1, 2, 3, 4, 5].includes(v as number);
const oneOf = (...list: readonly unknown[]): Check => (v) => list.includes(v);
const optional = (check: Check): Check => (v) => v === undefined || check(v);

/** The first field of `item` that isn't what it should be. */
const badField = (item: Obj, shape: Record<string, Check>) => Object.keys(shape).find((f) => !shape[f](item[f]));
const isObj = (shape: Record<string, Check>): Check => (v) => isObject(v) && badField(v, shape) === undefined;
const listOf = (shape: Record<string, Check>): Check => (v) => Array.isArray(v) && v.every(isObj(shape));

const day: Check = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const HOBBY: Record<string, Check> = {
  id: str, name: str, emoji: str, color: str, createdAt: str,
  status: oneOf(...HOBBY_STATUSES),
  wish: rating, effort: rating, cost: rating,
  energy: (v) => num(v) && (v as number) <= 100,
  monthlyCost: optional(num),
  health: (v) => isObject(v) && Object.entries(v).every(([area, level]) => (HEALTH_AREAS as string[]).includes(area) && [1, 2, 3].includes(level as number)),
  together: oneOf('no', 'could', 'yes'),
  rhythm: isObj({ times: pos, per: oneOf('week', 'month'), minutes: pos }),
  slots: listOf({ id: str, day: oneOf(0, 1, 2, 3, 4, 5, 6), time: optional(str), minutes: pos }),
  experience: listOf({ id: str, amount: pos, unit: oneOf('lesson', 'session', 'hour', 'month', 'year', 'course'), when: optional(str), note: optional(str) }),
  blockers: listOf({ id: str, title: str, done: (v) => typeof v === 'boolean', cost: optional(num) }),
  costs: optional(
    listOf({
      id: str, title: str, amount: pos, every: oneOf(...COST_EVERY), firstOn: day, lastOn: optional(day),
      bill: optional(isObj({ id: str, own: (v) => typeof v === 'boolean', categoryId: optional(str), since: optional(str), pending: optional(str), error: optional(str) })),
    })
  ),
  school: optional(isObj({ name: optional(str), program: optional(str), link: optional(str), contact: optional(str) })),
  startsOn: optional(day),
  later: optional((v) => typeof v === 'boolean'),
  level: optional(str), target: optional(str), notes: optional(str), linkedGoalId: optional(str),
};
const SESSION: Record<string, Check> = { id: str, hobbyId: str, date: day, minutes: optional(num) };

const invalid = (reason: string) => t('backup.invalid', { reason });

function checkRows(rows: unknown, key: string, label: string, shape: Record<string, Check>): string | null {
  if (!Array.isArray(rows)) return invalid(t('backup.notList', { key }));
  const seen = new Set<unknown>();
  for (const [i, row] of rows.entries()) {
    const where = t('backup.nth', { label, n: i + 1 });
    if (!isObject(row)) return invalid(t('backup.malformed', { where }));
    const bad = badField(row, shape);
    if (bad) return invalid(t('backup.malformedField', { where, field: bad }));
    if (seen.has(row.id)) return invalid(t('backup.duplicateId', { label, id: String(row.id) }));
    seen.add(row.id);
  }
  return null;
}

/** Null when it can be restored, otherwise why not. */
export function checkHobbies(v: unknown): string | null {
  if (!isObject(v)) return invalid(t('backup.badHobbies'));
  const rowsErr = checkRows(v.hobbies, 'hobbies', t('backup.item.hobby'), HOBBY) ?? checkRows(v.sessions, 'sessions', t('backup.item.hobbySession'), SESSION);
  if (rowsErr) return rowsErr;
  const ids = new Set((v.hobbies as Hobby[]).map((h) => h.id));
  if ((v.sessions as HobbySession[]).some((s) => !ids.has(s.hobbyId))) return invalid(t('backup.sessionOrphan'));
  const settingsOk =
    isObj({ weeklyHours: optional(num), monthlyBudget: optional(num) })(v.limits) &&
    isObj(Object.fromEntries(PRIORITY_FACTORS.map((f) => [f, oneOf(0, 1, 2, 3)])))(v.weights);
  return settingsOk ? null : invalid(t('backup.badHobbies'));
}
