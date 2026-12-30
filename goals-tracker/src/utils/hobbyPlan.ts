import type { Hobby, HobbyStage } from '../types';

// Where each hobby stands in the plan. A hobby's `status` keeps what it is to the person (doing it,
// going back, never tried, tried before); `later` and `startsOn` say when.

export const STAGES: HobbyStage[] = ['later', 'next', 'planned', 'now', 'past'];

export function stageOf(h: Hobby): HobbyStage {
  if (h.status === 'active') return 'now';
  if (h.status === 'past') return 'past';
  if (h.later) return 'later';
  return h.startsOn ? 'planned' : 'next';
}

type StageFields = Pick<Hobby, 'status' | 'later' | 'startsOn'>;

/** What changes when a hobby moves to a stage. One done now or before comes back as "want to return". */
export function moveFields(h: Hobby, stage: HobbyStage, startsOn?: string): StageFields {
  const waiting = h.status === 'active' || h.status === 'past' ? 'return' : h.status;
  switch (stage) {
    case 'now':
      return { status: 'active', later: undefined, startsOn: undefined };
    case 'past':
      return { status: 'past', later: undefined, startsOn: undefined };
    case 'later':
      return { status: waiting, later: true, startsOn: undefined };
    case 'planned':
      return { status: waiting, later: undefined, startsOn: startsOn ?? h.startsOn };
    case 'next':
      return { status: waiting, later: undefined, startsOn: undefined };
  }
}

/** Planned, and the day has come. */
export const isDue = (h: Hobby, today: string): boolean => stageOf(h) === 'planned' && h.startsOn! <= today;

/** A sensible start to offer: the first of next month. */
export function defaultStart(today: string): string {
  const [y, m] = today.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}
