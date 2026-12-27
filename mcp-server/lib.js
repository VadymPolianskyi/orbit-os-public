// Small helpers shared by the tool modules (reads and writes over the apps' documents).

class InputError extends Error {}

/** A tool answer that is not JSON text: MCP content blocks as they are (an image). */
class RawContent {
  constructor(content) {
    this.content = content;
  }
}

const st = (doc, key) => doc?.[key]?.state || {};
const cents = (n) => Math.round(Number(n) * 100);
const reais = (c) => (Number.isFinite(c) ? Math.round(c) / 100 : undefined);
const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : undefined);
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const sum = (xs, f = (x) => x) => xs.reduce((a, x) => a + (f(x) || 0), 0);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-mcp${counter++}`;

const ymKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const parseYm = (s) => ({ year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)) });
const ymIndex = (y, m) => y * 12 + (m - 1);
const fromIndex = (i) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
const nextMonthOf = (year, month) => fromIndex(ymIndex(year, month) + 1);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The store `key`'s state inside a document being changed, with its lists present. */
function slice(data, key, defaults, version = 1) {
  data[key] ||= { state: {}, version };
  const s = (data[key].state ||= {});
  for (const [k, v] of Object.entries(defaults)) if (s[k] === undefined || s[k] === null) s[k] = v;
  return s;
}

function byId(list, id, what, hint) {
  const x = (list || []).find((r) => r.id === id);
  if (!x) throw new InputError(`no ${what} with id "${id}"${hint ? ` (${hint} lists them)` : ''}`);
  return x;
}

/** Sets the given fields; undefined is skipped, null (or '') removes the field unless it is required. */
function patch(row, changes, required = []) {
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    if (v === null || v === '') {
      if (required.includes(k)) throw new InputError(`${k} cannot be cleared`);
      delete row[k];
    } else row[k] = v;
  }
  return row;
}

function need(input, fields, what) {
  for (const f of fields) if (input[f] === undefined || input[f] === null || input[f] === '') throw new InputError(`a new ${what} needs ${f}`);
}

const positive = (n, what = 'amountBRL') => {
  const c = cents(n);
  if (!(c > 0)) throw new InputError(`${what} must be more than zero`);
  return c;
};

function checkCategory(data, categoryId, subcategoryId) {
  const cats = st(data, 'finance-categories');
  const category = byId(cats.categories, categoryId, 'category', 'finance_reference');
  if (subcategoryId) {
    const sub = (cats.subcategories || []).find((s) => s.id === subcategoryId);
    if (!sub || sub.categoryId !== category.id) throw new InputError(`subcategory "${subcategoryId}" is not in ${category.name}`);
  }
  return category;
}

module.exports = {
  InputError, RawContent, st, cents, reais, round, compact, sum, norm, newId, ymKey, parseYm, ymIndex, fromIndex, nextMonthOf, daysInMonth,
  slice, byId, patch, need, positive, checkCategory,
};
