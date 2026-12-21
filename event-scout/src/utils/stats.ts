import type { Category, EventStatus, MyEvent } from '../types';
import { STATUSES } from './status';

export function countByStatus(myEvents: MyEvent[]): Record<EventStatus, number> {
  const acc = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<EventStatus, number>;
  for (const e of myEvents) acc[e.status]++;
  return acc;
}

export interface CategoryBreakdownRow {
  category: Category;
  visited: number;
  dismissed: number;
  total: number;
}

export function categoryBreakdown(myEvents: MyEvent[], categories: Category[]): CategoryBreakdownRow[] {
  return categories
    .map((category) => {
      const items = myEvents.filter((e) => e.category === category);
      return {
        category,
        visited: items.filter((e) => e.status === 'visited').length,
        dismissed: items.filter((e) => e.status === 'dismissed').length,
        total: items.length,
      };
    })
    .filter((row) => row.total > 0);
}
