// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { EventCard } from './EventCard';
import { makeEvent } from '../test/fixtures';
import { cleanup, click, render } from '../test/render';
import { setLang } from '../i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('EventCard', () => {
  it('shows match score, why it fits, the vibe, tag chips and distance', async () => {
    const event = makeEvent({
      score: 87, fitReason: 'Jazz com vista para o mar.', vibe: 'Imagine: sol se pondo, sax ao vivo.',
      tags: ['jazz', 'sunset', 'tech'], matchTags: ['jazz'], venue: 'Praia do Rosa', city: 'Imbituba', distanceKm: 78,
    });
    const { container } = await render(<EventCard event={event} onToggleSave={() => {}} />);
    const text = container.textContent;
    expect(text).toContain('87% para você');
    expect(text).toContain('Jazz com vista para o mar.');
    expect(text).toContain('Imagine: sol se pondo, sax ao vivo.');
    expect(text).toContain('Jazz');
    expect(text).toContain('Pôr do sol');
    expect(text).toContain('78 km');
  });

  it('speaks English when the person picked it, keeping the event text from the server as is', async () => {
    void setLang('en');
    try {
      const event = makeEvent({ score: 87, category: 'music', vibe: 'Imagine: sol se pondo.', tags: ['sunset'], dateLabel: '' });
      const { container } = await render(<EventCard event={event} onToggleSave={() => {}} />);
      const text = container.textContent;
      expect(text).toContain('87% for you');
      expect(text).toContain('Concerts');
      expect(text).toContain('Sunset');
      expect(text).toContain('Date to be confirmed');
      expect(text).toContain('Imagine: sol se pondo.');
    } finally {
      void setLang('pt');
    }
  });

  it('labels venue photos and AI illustrations, and uses an existing illustration when there is no photo', async () => {
    const venue = await render(<EventCard event={makeEvent({ imageUrl: 'https://i/v.jpg', imageSource: 'commons' })} onToggleSave={() => {}} />);
    expect(venue.container.textContent).toContain('Foto do local');
    cleanup();
    const ai = await render(<EventCard event={makeEvent({ illustrationUrl: '/api/images/abc.png' })} onToggleSave={() => {}} />);
    expect(ai.container.querySelector('img')?.getAttribute('src')).toBe('/api/images/abc.png');
    expect(ai.container.textContent).toContain('Ilustração IA');
  });

  it('asks why before dismissing', async () => {
    const onDismiss = vi.fn();
    const { container } = await render(<EventCard event={makeEvent()} onToggleSave={() => {}} onDismiss={onDismiss} />);
    await click(container.querySelector('button[title="Não tenho interesse"]'));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[role="menuitem"]')).toHaveLength(6);
    await click(container.querySelector('[data-reason="bad_date"]'));
    expect(onDismiss).toHaveBeenCalledWith('bad_date');
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('asks "Gostou?" on visited events and toggles the rating', async () => {
    const onRate = vi.fn();
    const { container } = await render(
      <EventCard event={makeEvent()} status="visited" rating="liked" variant="mine" onToggleSave={() => {}} onRate={onRate} />
    );
    expect(container.textContent).toContain('Gostou?');
    await click(container.querySelector('button[title="Gostei"]'));
    expect(onRate).toHaveBeenCalledWith(null); // already liked → clear
    await click(container.querySelector('button[title="Não gostei"]'));
    expect(onRate).toHaveBeenCalledWith(false);
  });
});
