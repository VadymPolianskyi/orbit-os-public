// Three-way merge of two versions of a synced document that both started from `base`.
// SHARED FILE: the same copy lives in finance-tracker, investment-tracker, fitness-tracker
// and goals-tracker under src/sync/. Change all four together (the suite shares no code).
//
// The rules, applied recursively:
//   - Lists of objects with an `id`: merged item by item. An item added on either side is
//     kept; one deleted on either side is dropped, unless the other side edited it (an
//     edit beats a delete, so nobody's typing is lost). Edited on both sides: mine wins.
//   - Lists of plain values (strings, numbers): treated as sets — additions from both
//     sides kept, removals from both sides applied.
//   - Other lists: mine if I changed it, otherwise theirs.
//   - Objects: key by key, with the same add/delete rules.
//   - Plain values: mine if I changed it, otherwise theirs.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => deepEqual(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = Object.keys(ao);
  if (keys.length !== Object.keys(bo).length) return false;
  return keys.every((k) => Object.prototype.hasOwnProperty.call(bo, k) && deepEqual(ao[k], bo[k]));
}

const isObject = (v: unknown): v is JsonObject => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasId = (v: unknown): v is JsonObject & { id: string | number } =>
  isObject(v) && (typeof v.id === 'string' || typeof v.id === 'number');
const isPrimitive = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** Merge `mine` and `theirs`, two edits of `base`. `base` may be undefined (nothing in common). */
export function mergeDocs(base: Json | undefined, mine: Json | undefined, theirs: Json | undefined): Json | undefined {
  if (deepEqual(mine, theirs)) return mine;
  if (deepEqual(base, mine)) return theirs; // only they changed it
  if (deepEqual(base, theirs)) return mine; // only I changed it

  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const baseList = Array.isArray(base) ? base : [];
    if (isIdList(mine) && isIdList(theirs) && isIdList(baseList)) return mergeIdLists(baseList, mine, theirs);
    if (mine.every(isPrimitive) && theirs.every(isPrimitive) && baseList.every(isPrimitive)) {
      return mergeSets(baseList, mine, theirs);
    }
    return mine;
  }
  if (isObject(mine) && isObject(theirs)) {
    return mergeObjects(isObject(base) ? base : {}, mine, theirs);
  }
  return mine; // both changed a plain value (or changed its type): mine wins
}

function isIdList(list: Json[]): boolean {
  return list.every(hasId);
}

function mergeObjects(base: JsonObject, mine: JsonObject, theirs: JsonObject): JsonObject {
  const out: JsonObject = {};
  const keys = new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(base)]);
  for (const key of keys) {
    const inBase = key in base;
    const inMine = key in mine;
    const inTheirs = key in theirs;
    if (inMine && inTheirs) {
      const merged = mergeDocs(base[key], mine[key], theirs[key]);
      if (merged !== undefined) out[key] = merged;
    } else if (inMine) {
      // They deleted it (or never had it): keep it only if it's new or I edited it.
      if (!inBase || !deepEqual(base[key], mine[key])) out[key] = mine[key];
    } else if (inTheirs) {
      if (!inBase || !deepEqual(base[key], theirs[key])) out[key] = theirs[key];
    }
  }
  return out;
}

function mergeIdLists(base: Json[], mine: Json[], theirs: Json[]): Json[] {
  const key = (v: Json) => String((v as JsonObject).id);
  const baseById = new Map(base.map((v) => [key(v), v]));
  const theirsById = new Map(theirs.map((v) => [key(v), v]));
  const mineIds = new Set(mine.map(key));
  const out: Json[] = [];
  const seen = new Set<string>();

  for (const item of mine) {
    const id = key(item);
    if (seen.has(id)) continue; // never let a merge produce a duplicate id
    seen.add(id);
    const old = baseById.get(id);
    const other = theirsById.get(id);
    if (other !== undefined) {
      out.push(mergeDocs(old, item, other) as Json);
    } else if (old === undefined || !deepEqual(old, item)) {
      out.push(item); // added by me, or edited by me while they deleted it
    }
    // else: they deleted it and I didn't touch it
  }
  // Their additions (and their edits to items I deleted), in their order, at the place
  // after the item that precedes them in their list.
  for (let i = 0; i < theirs.length; i++) {
    const item = theirs[i];
    const id = key(item);
    if (mineIds.has(id) || seen.has(id)) continue;
    const old = baseById.get(id);
    if (old !== undefined && deepEqual(old, item)) continue; // I deleted it, they didn't touch it
    seen.add(id);
    out.splice(placeFor(out, theirs, i, key), 0, item);
  }
  return out;
}

// Where to insert their item i: after its nearest earlier neighbour that is already in
// `out`; failing that, before its nearest later one; failing that, at the end.
function placeFor(out: Json[], theirs: Json[], i: number, key: (v: Json) => string): number {
  for (let j = i - 1; j >= 0; j--) {
    const at = out.findIndex((v) => key(v) === key(theirs[j]));
    if (at !== -1) return at + 1;
  }
  for (let j = i + 1; j < theirs.length; j++) {
    const at = out.findIndex((v) => key(v) === key(theirs[j]));
    if (at !== -1) return at;
  }
  return out.length;
}

function mergeSets(base: Json[], mine: Json[], theirs: Json[]): Json[] {
  const k = (v: Json) => JSON.stringify(v);
  const baseSet = new Set(base.map(k));
  const mineSet = new Set(mine.map(k));
  const theirsSet = new Set(theirs.map(k));
  const out: Json[] = [];
  const seen = new Set<string>();
  for (const v of mine) {
    const s = k(v);
    if (seen.has(s)) continue;
    if (baseSet.has(s) && !theirsSet.has(s)) continue; // they removed it
    seen.add(s);
    out.push(v);
  }
  for (const v of theirs) {
    const s = k(v);
    if (seen.has(s) || mineSet.has(s)) continue;
    if (baseSet.has(s)) continue; // I removed it
    seen.add(s);
    out.push(v);
  }
  return out;
}
