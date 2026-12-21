// i18n-ignore-file: one-off data migration; the names and notes it writes are stored user data.
import { nanoid } from '../store/nanoid';

/**
 * One-time migration: adds an "Eletrônicos" category (phone cases, cables,
 * chargers, gadgets — there was no home for these before) plus a starter set
 * of subcategories. Additive only, matched by name (case/accent-insensitive)
 * so it won't duplicate if the user already made an equivalent category by hand.
 *
 * Runs once, guarded by 'finance-categories-v3-electronics-migrated' in localStorage.
 */
const ELECTRONICS_CATEGORY = { name: 'Eletrônicos', color: '#10b981', icon: '🔌' };
const ELECTRONICS_SUBCATEGORIES = ['Acessórios', 'Aparelhos', 'Reparo/Assistência técnica'];

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function addElectronicsCategory(): void {
  if (localStorage.getItem('finance-categories-v3-electronics-migrated')) return;

  const raw = localStorage.getItem('finance-categories');
  const parsed: {
    state: {
      categories: { id: string; name: string }[];
      subcategories: { id: string; categoryId: string; name: string }[];
    };
    version: number;
  } = raw ? JSON.parse(raw) : { state: { categories: [], subcategories: [] }, version: 0 };

  parsed.state.subcategories = parsed.state.subcategories || [];

  const existingCategory = parsed.state.categories.find(
    (c) => normalizeName(c.name) === normalizeName(ELECTRONICS_CATEGORY.name)
  );
  const categoryId = existingCategory ? existingCategory.id : nanoid();
  if (!existingCategory) {
    parsed.state.categories.push({ ...ELECTRONICS_CATEGORY, id: categoryId });
  }

  const existingSubNames = new Set(
    parsed.state.subcategories.filter((s) => s.categoryId === categoryId).map((s) => normalizeName(s.name))
  );
  const subsToAdd = ELECTRONICS_SUBCATEGORIES.filter((name) => !existingSubNames.has(normalizeName(name)));
  parsed.state.subcategories.push(...subsToAdd.map((name) => ({ id: nanoid(), categoryId, name })));

  if (!existingCategory || subsToAdd.length > 0) {
    localStorage.setItem('finance-categories', JSON.stringify(parsed));
    console.log(
      `[Finança] Added Eletrônicos category${subsToAdd.length ? ` with subcategories: ${subsToAdd.join(', ')}` : ''}`
    );
  }

  localStorage.setItem('finance-categories-v3-electronics-migrated', '1');
}
