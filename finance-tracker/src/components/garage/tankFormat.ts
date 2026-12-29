/** One hue, two steps: what was already there (dark) and what went in (bright). */
export const TANK_BEFORE = '#b45309';
export const TANK_ADDED = '#fbbf24';

export const fmtLiters = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L`;
export const pctOf = (liters: number, capacity: number) => `${Math.round((liters / capacity) * 100)}%`;
