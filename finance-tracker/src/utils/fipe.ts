import type { Vehicle } from '../types';

/**
 * FIPE prices from the public parallelum mirror (keyless, CORS-enabled). Only
 * the vehicle's model path is sent — nothing about the user. Each answer is
 * cached per path, and every distinct reference month is kept, so the
 * Garagem can show how the price moved since the app first saw it.
 */
const BASE = 'https://parallelum.com.br/fipe/api/v1/carros/marcas';
const CACHE_KEY = 'finance-fipe-cache';
const MAX_AGE_MS = 24 * 3600 * 1000;

export interface FipeQuote {
  value: number; // centavos
  reference: string; // "dezembro de 2026"
  code: string;
  model: string;
  fetchedAt: string;
}

interface CacheEntry {
  latest: FipeQuote;
  history: { reference: string; value: number }[];
}
type Cache = Record<string, CacheEntry>;

export function fipePath(v: Vehicle): string | null {
  const f = v.fipe;
  return f ? `${f.brand}/modelos/${f.model}/anos/${f.year}` : null;
}

function readCache(): Cache {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Cache) : {};
  } catch {
    return {};
  }
}

export function cachedFipe(path: string): CacheEntry | null {
  return readCache()[path] ?? null;
}

export function isFipeStale(entry: CacheEntry | null): boolean {
  return !entry || Date.now() - new Date(entry.latest.fetchedAt).getTime() > MAX_AGE_MS;
}

/** "R$ 109.104,00" → 10910400 */
export function parseFipeValue(text: string): number {
  const n = Number(text.replace(/[^\d,]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function mergeQuote(entry: CacheEntry | null, quote: FipeQuote): CacheEntry {
  const history = (entry?.history ?? []).filter((h) => h.reference !== quote.reference);
  return { latest: quote, history: [...history, { reference: quote.reference, value: quote.value }].slice(-36) };
}

export async function fetchFipe(path: string): Promise<CacheEntry> {
  const res = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`FIPE ${res.status}`);
  const json = (await res.json()) as { Valor?: string; MesReferencia?: string; CodigoFipe?: string; Modelo?: string };
  const value = parseFipeValue(json.Valor ?? '');
  if (!value) throw new Error('FIPE sem valor');
  const quote: FipeQuote = {
    value,
    reference: json.MesReferencia ?? '',
    code: json.CodigoFipe ?? '',
    model: json.Modelo ?? '',
    fetchedAt: new Date().toISOString(),
  };
  const cache = readCache();
  const next = mergeQuote(cache[path] ?? null, quote);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...cache, [path]: next }));
  } catch {
    // cache is a nicety
  }
  return next;
}
