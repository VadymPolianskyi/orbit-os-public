let counter = 0;
export function nanoid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${counter++}`;
}
