// Shared anywhere two names need to be compared ignoring case/accents
// (e.g. matching a wallet or asset symbol during import/lookup).
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
