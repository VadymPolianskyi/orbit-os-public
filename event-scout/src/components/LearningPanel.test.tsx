// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { LearningPanel } from './LearningPanel';
import { cleanup, click, flush, render } from '../test/render';
import type { Profile } from '../types';
import { setLang } from '../i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const profile = (over: Partial<Profile> = {}): Profile => ({
  preferences: { likes: '', dislikes: '' },
  learned: { likes: 'jazz perto do mar', dislikes: '', updatedAt: '2026-11-20T12:00:00Z', feedbackCount: 10 },
  tagWeights: [
    { tag: 'sea', weight: 2.6, seed: 2, bias: 0 },
    { tag: 'jazz', weight: 2, seed: 2, bias: 0 },
    { tag: 'tech', weight: 0.2, seed: 0.5, bias: 0 },
    { tag: 'funk', weight: -3, seed: -3, bias: 0 },
  ],
  facets: [{ id: 'sea_sunset', label: 'Mar e pôr do sol', prior: 0.75, utility: 0.82, positive: 3, negative: 0 }],
  distanceToleranceKm: 30,
  feedbackCount: 12,
  memory: { venues: ['Jazzinn'], sources: [], avoidTitles: [] },
  reflectEvery: 15,
  ...over,
});

describe('LearningPanel', () => {
  it('shows the learned summary, liked and avoided themes, facet performance and venues', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => profile() })));
    const { container } = await render(<LearningPanel />);
    await flush();
    const text = container.textContent;
    expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe('jazz perto do mar');
    expect(text).toContain('Mar');
    expect(text).toContain('Funk');
    expect(text).not.toContain('Tecnologia'); // near-neutral themes aren't listed
    expect(text).toContain('Mar e pôr do sol');
    expect(text).toContain('82%');
    expect(text).toContain('Jazzinn');
    expect(text).toContain('próximo resumo automático em 13 sinais');
  });

  it('nudges a theme', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url === '/api/profile/tag' ? profile({ tagWeights: [{ tag: 'sea', weight: 3, seed: 2, bias: 1 }] }) : profile()),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = await render(<LearningPanel />);
    await flush();
    await click(container.querySelector('button[aria-label="Mais Mar"]'));
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/profile/tag') as unknown as [string, RequestInit];
    expect(JSON.parse(String(call[1].body))).toEqual({ tag: 'sea', delta: 1 });
  });
});
