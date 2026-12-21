// @vitest-environment jsdom
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventList } from './EventList';
import { EVENT_CATEGORIES } from '../utils/categories';
import { makeEvent } from '../test/fixtures';
import { cleanup, render } from '../test/render';
import { setLang } from '../i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

beforeEach(() => {
  // EventAiNote fetches on mount — not what's under test here.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: 'AI_NOT_CONFIGURED' }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const props = {
  statusById: new Map(),
  onToggleSave: () => {},
  emptyIcon: '',
  emptyTitle: 'vazio',
  emptyDescription: '',
};

describe('EventList grouping', () => {
  // Regression: Gemini may tag kind "event" with an activity category (e.g. a
  // dated wine tasting as "gastronomy"). With 2+ groups on screen, such an
  // event matched no group and silently disappeared.
  it('does not drop an event whose category belongs to the other kind', async () => {
    const events = [
      makeEvent({ id: 'a', title: 'Show A', category: 'music' }),
      makeEvent({ id: 'b', title: 'Peça B', category: 'theater' }),
      makeEvent({ id: 'c', title: 'Degustação C', category: 'gastronomy' }),
    ];
    const { container } = await render(<EventList {...props} events={events} categories={EVENT_CATEGORIES} />);
    const titles = Array.from(container.querySelectorAll('h3')).map((h) => h.textContent);
    expect(titles).toEqual(expect.arrayContaining(['Show A', 'Peça B', 'Degustação C']));
  });

  it('shows the empty state with no events', async () => {
    const { container } = await render(<EventList {...props} events={[]} categories={EVENT_CATEGORIES} />);
    expect(container.textContent).toContain('vazio');
  });

  it('collapses groups larger than 6 by default', async () => {
    const many = Array.from({ length: 7 }, (_, i) => makeEvent({ id: `m${i}`, title: `Show ${i}`, category: 'music' }));
    const events = [...many, makeEvent({ id: 't', title: 'Peça', category: 'theater' })];
    const { container } = await render(<EventList {...props} events={events} categories={EVENT_CATEGORIES} />);
    const titles = Array.from(container.querySelectorAll('h3')).map((h) => h.textContent);
    expect(titles).toEqual(['Peça']);
  });
});
