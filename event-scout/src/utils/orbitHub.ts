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
