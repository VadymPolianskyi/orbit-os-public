// Shared by the recurring-pattern detector, trend selectors, and ad-hoc
// spending aggregation — anywhere two expense names need to be compared
// ignoring case/accents (e.g. "Mercado" vs "mercado").
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
