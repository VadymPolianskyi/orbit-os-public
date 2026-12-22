import { t } from '../i18n';
import type { AiNote, CitySourceStatus, DismissReason, EventItem, EventPreferences, SearchEngine, EventStatus, GeminiSettings, GeminiSettingsWithTest, ManualEventInput, MyEvent, PinnedCity, Profile, Tag } from '../types';

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // Prefer the server's own (Portuguese) message, e.g. the research cooldown.
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || t('app.apiStatus', { status: res.status }));
  }
  return res.json();
}

// AI note errors carry a machine-readable code from the backend (e.g.
// "AI_NOT_CONFIGURED" when ANTHROPIC_API_KEY isn't set) — surfaced as a typed
// error instead of a generic thrown Error so the UI can tell "not set up" apart
// from "the request just failed."
export class AiNoteError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export const api = {
  getCities: () => fetch('/api/cities').then((r) => json<PinnedCity[]>(r)),

  addCity: (city: PinnedCity) =>
    fetch('/api/cities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(city),
    }).then((r) => json<PinnedCity[]>(r)),

  removeCity: (id: number) =>
    fetch(`/api/cities/${id}`, { method: 'DELETE' }).then((r) => json<PinnedCity[]>(r)),

  runResearch: () =>
    fetch('/api/research', { method: 'POST' }).then((r) =>
      json<{ events: EventItem[]; sourceStatus: CitySourceStatus[]; lastResearch: string | null }>(r)
    ),

  getEvents: () =>
    fetch('/api/events').then((r) => json<{ events: EventItem[]; lastResearch: string | null }>(r)),

  getMyEvents: () => fetch('/api/my-events').then((r) => json<MyEvent[]>(r)),

  // `reason` only matters for status 'dismissed' — it tells the learning loop
  // whether the dismissal says anything about taste (see server/ranking/learning.js).
  addMyEvent: (event: EventItem, status?: EventStatus, reason?: DismissReason) =>
    fetch('/api/my-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...event, ...(status ? { status } : {}), ...(reason ? { reason } : {}) }),
    }).then((r) => json<MyEvent[]>(r)),

  updateMyEventStatus: (id: string, status: EventStatus, reason?: DismissReason) =>
    fetch(`/api/my-events/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reason ? { status, reason } : { status }),
    }).then((r) => json<MyEvent[]>(r)),

  rateMyEvent: (id: string, liked: boolean | null) =>
    fetch(`/api/my-events/${encodeURIComponent(id)}/rating`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ liked }),
    }).then((r) => json<MyEvent[]>(r)),

  removeMyEvent: (id: string) =>
    fetch(`/api/my-events/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => json<MyEvent[]>(r)),

  addManualEvent: (input: ManualEventInput) =>
    fetch('/api/manual-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }).then((r) => json<EventItem>(r)),

  removeManualEvent: (id: string) =>
    fetch(`/api/manual-events/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => json<EventItem[]>(r)),

  getSettings: () => fetch('/api/settings').then((r) => json<GeminiSettings>(r)),

  saveGeminiSettings: (input: { geminiApiKey?: string; geminiProjectId?: string | null; preferences?: EventPreferences; searchEngine?: SearchEngine }) =>
    fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }).then((r) => json<GeminiSettingsWithTest>(r)),

  testGeminiSettings: () =>
    fetch('/api/settings/test', { method: 'POST' }).then((r) => json<GeminiSettingsWithTest>(r)),

  clearGeminiApiKey: () =>
    fetch('/api/settings/gemini-api-key', { method: 'DELETE' }).then((r) => json<GeminiSettings>(r)),

  getProfile: () => fetch('/api/profile').then((r) => json<Profile>(r)),

  nudgeTag: (tag: Tag, delta: number) =>
    fetch('/api/profile/tag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tag, delta }),
    }).then((r) => json<Profile>(r)),

  saveLearned: (likes: string, dislikes: string) =>
    fetch('/api/profile/learned', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ likes, dislikes }),
    }).then((r) => json<Profile>(r)),

  reflectProfile: () => fetch('/api/profile/reflect', { method: 'POST' }).then((r) => json<Profile>(r)),

  resetLearning: () => fetch('/api/profile/learning', { method: 'DELETE' }).then((r) => json<Profile>(r)),

  // Lazily generates (or returns the cached) AI illustration for an event.
  getIllustration: (id: string) =>
    fetch(`/api/events/${encodeURIComponent(id)}/illustration`, { method: 'POST' }).then((r) => json<{ url: string }>(r)),

  getAiNote: async (id: string): Promise<AiNote> => {
    const res = await fetch(`/api/events/${encodeURIComponent(id)}/ai-note`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiNoteError(body.error || t('app.apiStatus', { status: res.status }));
    return body;
  },
};
