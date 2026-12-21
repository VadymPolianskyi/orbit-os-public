// i18n-ignore-file: one-off data migration; the names and notes it writes are stored user data.
import { nanoid } from '../store/nanoid';

/**
 * One-time migration: adds a set of specific, commonly-needed categories that
 * weren't in the original seed — additive only, never touches or removes any
 * category the user already has (so custom ones like "Empresa"/"Carro"/"Ozzy"
 * are left exactly as-is). Matched by name (case/accent-insensitive) so it
 * won't create a duplicate if the user already made an equivalent one by hand.
 *
 * Runs once, guarded by 'finance-categories-v2-migrated' flag in localStorage.
 */
const RECOMMENDED_CATEGORIES = [
  { name: 'Alimentação', color: '#84cc16', icon: '🛒' },
  { name: 'Restaurantes', color: '#f97316', icon: '🍔' },
  { name: 'Combustível', color: '#eab308', icon: '⛽' },
  { name: 'Viagem', color: '#0ea5e9', icon: '✈️' },
  { name: 'Vestuário', color: '#a855f7', icon: '👕' },
  { name: 'Cuidados Pessoais', color: '#f43f5e', icon: '💇' },
  { name: 'Presentes', color: '#d946ef', icon: '🎁' },
  { name: 'Impostos', color: '#78716c', icon: '🧾' },
  { name: 'Manutenção', color: '#0891b2', icon: '🔧' },
  { name: 'Seguros', color: '#14b8a6', icon: '🛡️' },
  { name: 'Doações', color: '#e11d48', icon: '❤️' },
];

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function addRecommendedCategories(): void {
  if (localStorage.getItem('finance-categories-v2-migrated')) return;

  const raw = localStorage.getItem('finance-categories');
  const parsed: { state: { categories: { id: string; name: string }[] }; version: number } = raw
    ? JSON.parse(raw)
    : { state: { categories: [] }, version: 0 };

  const existingNames = new Set(parsed.state.categories.map((c) => normalizeName(c.name)));
  const toAdd = RECOMMENDED_CATEGORIES.filter((c) => !existingNames.has(normalizeName(c.name)));

  if (toAdd.length > 0) {
    parsed.state.categories.push(...toAdd.map((c) => ({ ...c, id: nanoid() })));
    localStorage.setItem('finance-categories', JSON.stringify(parsed));
    console.log(`[Finança] Added ${toAdd.length} recommended categories:`, toAdd.map((c) => c.name).join(', '));
  }

  localStorage.setItem('finance-categories-v2-migrated', '1');
}
