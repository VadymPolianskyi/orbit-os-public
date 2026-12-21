import type { EventItem, MyEvent } from '../types';

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'e1',
    source: 'gemini-search',
    kind: 'event',
    title: 'Sexta Jazz',
    url: 'https://example.com/sexta-jazz',
    city: 'Florianópolis',
    uf: 'SC',
    dateLabel: 'sex, 25 set',
    startDate: '2026-09-25T23:00:00.000Z',
    category: 'music',
    fetchedAt: '2026-09-22T12:00:00.000Z',
    ...overrides,
  };
}

export function makeMyEvent(overrides: Partial<MyEvent> = {}): MyEvent {
  return {
    ...makeEvent(),
    savedAt: '2026-09-22T12:00:00.000Z',
    statusUpdatedAt: '2026-09-22T12:00:00.000Z',
    status: 'interested',
    ...overrides,
  };
}
