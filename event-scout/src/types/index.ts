// "Events" are one-time scheduled happenings (concerts, theater, conferences).
// "Activities" are experiential/bookable things you do (tours, workshops, tastings)
// — not tied to a single showtime the same way. Different categories, shown in
// separate parts of the UI, but sharing one EventItem shape and pipeline.
export type Kind = 'event' | 'activity';
export type EventCategory =
  | 'sports'
  | 'music'
  | 'theater'
  | 'comedy'
  | 'professional'
  | 'government'
  | 'culture'
  | 'other';
export type ActivityCategory = 'tour' | 'workshop' | 'gastronomy' | 'other';
export type Category = EventCategory | ActivityCategory;

export interface PriceInfo {
  isFree: boolean;
  label?: string; // e.g. "A partir de R$ 6,00" — only set when a concrete amount is known
}

// Controlled vocabulary the model tags every event with — the ranking learns
// per tag (server/ranking/tags.js). Labels/icons: src/utils/tags.ts.
export type Tag =
  | 'jazz' | 'classical' | 'rock' | 'mpb' | 'big_show' | 'comedy' | 'theater' | 'dance' | 'cinema'
  | 'festival' | 'sea' | 'sunset' | 'outdoor' | 'romantic' | 'free' | 'public' | 'heritage' | 'exhibition'
  | 'gastronomy' | 'family' | 'nightlife' | 'dj' | 'sports_watch' | 'sports_do' | 'tech' | 'workshop'
  | 'tour' | 'religious' | 'funk';

export type ImageSource = 'event' | 'venue' | 'commons';

export interface EventItem {
  id: string;
  source: string;
  kind: Kind;
  title: string;
  url: string;
  imageUrl?: string;
  description?: string;
  whyAttend?: string; // short "why it's worth going" line — currently only populated by gemini-search
  venue?: string;
  city: string;
  uf: string;
  cityId?: number;
  cityLabel?: string;
  dateLabel: string;
  startDate: string | null; // ISO — null when the source's date text couldn't be parsed
  category: Category;
  price?: PriceInfo; // absent when the source gives no free/price signal at all
  fetchedAt: string;

  // --- Discovery + ranking (server/ranking, server/ai/curate.js) ---
  tags?: Tag[];
  facet?: string; // which search facet found it (sources/facets.js)
  venueUrl?: string;
  distanceKm?: number; // from the search area's main city; 0 inside the area
  areaCityIds?: number[];
  fit?: number; // curation model's 0–100 "would this person want to go"
  fitReason?: string; // one PT line: why it fits
  vibe?: string; // "Imagine: …" — what being there feels like
  score?: number; // 0–100, recomputed by the server on every read
  matchTags?: Tag[]; // the user's favourite tags this event has

  // --- Images ---
  imageSource?: ImageSource; // where imageUrl came from
  imageCredit?: string; // Wikimedia Commons file page, for commons photos
  illustrationUrl?: string; // AI illustration already generated for it
  brokenUrl?: string; // the model's link, when it led to another event's page (url is then a Google search)
}

export type EventStatus = 'interested' | 'going' | 'visited' | 'dismissed';

export type DismissReason = 'not_my_type' | 'too_far' | 'bad_date' | 'already_know' | 'bad_info';

export interface MyEvent extends EventItem {
  savedAt: string;
  status: EventStatus;
  statusUpdatedAt: string;
  dismissReason?: DismissReason;
  rating?: 'liked' | 'disliked'; // "Gostou?" after going
}

export interface ManualEventInput {
  title: string;
  url: string;
  kind: Kind;
  category: Category;
  venue?: string;
  city?: string;
  uf?: string;
  startDate: string | null;
  dateLabel: string;
  description?: string;
}

export interface PinnedCity {
  id: number; // IBGE municipio id
  nome: string;
  uf: string;
}

export interface SourceStatusEntry {
  source: string;
  ok: boolean;
  count?: number;
  error?: string;
  skipped?: boolean; // source doesn't cover this city/state (e.g. an SC-only source outside SC)
  facets?: { facet: string; ok: boolean; count: number; error?: string }[];
}

export interface CitySourceStatus {
  city: string;
  sources: SourceStatusEntry[];
}

export type DateRange = 'today' | 'week' | 'month' | 'quarter' | 'all';

export interface EventPreferences {
  likes: string;
  dislikes: string;
}

export type SearchEngine = 'both' | 'gemini' | 'openai';

export interface GeminiSettings {
  geminiApiKeySet: boolean;
  // 'env' = GEMINI_API_KEY in server/.env (takes priority), 'settings' = the
  // fallback key entered in this modal. The raw key is never sent to the browser.
  geminiApiKeySource: 'env' | 'settings' | null;
  geminiApiKeyPreview: string | null;
  geminiProjectId: string | null;
  searchEngine: SearchEngine;
  openaiConfigured?: boolean; // only from GET: ai-server is running and has a key
  preferences: EventPreferences;
}

export interface GeminiTestResult {
  ok: boolean;
  message: string;
  links: { label: string; url: string }[];
}

export type GeminiSettingsWithTest = GeminiSettings & { test: GeminiTestResult | null };

export interface AiNote {
  text: string;
  interesting: boolean | null;
  generatedAt: string;
}

// "O que aprendi sobre você" — GET /api/profile.
export interface LearnedSummary {
  likes: string;
  dislikes: string;
  updatedAt: string | null;
  feedbackCount: number;
}

export interface Profile {
  preferences: EventPreferences;
  learned: LearnedSummary;
  tagWeights: { tag: Tag; weight: number; seed: number; bias: number }[];
  facets: { id: string; label: string; prior: number; utility: number; positive: number; negative: number }[];
  distanceToleranceKm: number;
  feedbackCount: number;
  memory: { venues: string[]; sources: string[]; avoidTitles: string[] };
  reflectEvery: number;
}
