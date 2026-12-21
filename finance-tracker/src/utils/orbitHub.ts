// The Orbit hub that embeds this app. Messages are only posted to (and only
// accepted from) these origins — posting with '*' would hand salary/summary
// data to any page that frames this app. Override with VITE_HUB_ORIGIN.
const HUB_ORIGINS = [import.meta.env.VITE_HUB_ORIGIN || 'http://localhost:5176', 'http://127.0.0.1:5176'];

/** The trusted hub origin framing this app, or null when standalone / framed by anything else. */
function hubOrigin(): string | null {
  if (window.parent === window) return null;
  // Chrome/Safari expose the real parent origin; Firefox doesn't, so fall back
  // to the configured hub origin (postMessage then only delivers if it matches).
  const ancestor = window.location.ancestorOrigins?.[0];
  if (ancestor) return HUB_ORIGINS.includes(ancestor) ? ancestor : null;
  return HUB_ORIGINS[0];
}

export function postToHub(message: unknown): void {
  const origin = hubOrigin();
  if (origin) window.parent.postMessage(message, origin);
}

export function isFromHub(e: MessageEvent): boolean {
  return HUB_ORIGINS.includes(e.origin);
}

/**
 * The in-app path the hub asks this app to open (`{source:'orbit-hub', type:'orbit:open', path}`),
 * sent by the hub's quick actions, e.g. `/spending?add=1`. Null for anything else, or for a path
 * that isn't a plain in-app path (absolute URLs and `//host` are refused).
 */
export function hubOpenPath(e: MessageEvent): string | null {
  if (!isFromHub(e)) return null;
  const d = e.data as { source?: unknown; type?: unknown; path?: unknown } | null;
  if (!d || d.source !== 'orbit-hub' || d.type !== 'orbit:open' || typeof d.path !== 'string') return null;
  if (!d.path.startsWith('/') || d.path.startsWith('//') || d.path.includes('\\')) return null;
  return d.path;
}
