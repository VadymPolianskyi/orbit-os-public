import { APP_URLS } from '../config';

// Target origin for hub → iframe posts, derived from the app's configured URL
// (see config.ts) so a message can only land on the app it was meant for.
// Returns 'null' (the opaque origin) for anything unparsable — callers should
// check isTrustedOrigin() on the result before posting when the URL isn't
// one of the config constants.
export function targetOriginFor(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return 'null';
  }
}

// postMessage trust boundary for the hub: only the exact origins of the apps
// it embeds (config.ts APP_URLS — each overridable via VITE_*) are accepted.
// Every embedded app's iframe origin is its configured URL's origin, so
// nothing else (another localhost port, a 127.0.0.1 alias, a remote page)
// can drive the hub's relays, route memory, theme or dashboard summaries.
const TRUSTED_ORIGINS = new Set(
  Object.values(APP_URLS)
    .map(targetOriginFor)
    .filter((o) => o !== 'null')
);

export const isTrustedOrigin = (origin: string): boolean => TRUSTED_ORIGINS.has(origin);
