import type { AppId } from './types';

// Ports for the apps this hub embeds — override via Vite env vars if needed.
export const GOALS_URL = import.meta.env.VITE_GOALS_URL || 'http://localhost:5179';
export const FINANCE_URL = import.meta.env.VITE_FINANCE_URL || 'http://localhost:5174';
export const INVESTMENT_URL = import.meta.env.VITE_INVESTMENT_URL || 'http://localhost:5177';
export const EVENTS_APP_URL = import.meta.env.VITE_EVENTS_APP_URL || 'http://localhost:5175';
export const EVENTS_API_URL = import.meta.env.VITE_EVENTS_API_URL || 'http://localhost:8745';
export const FITNESS_URL = import.meta.env.VITE_FITNESS_URL || 'http://localhost:5178';
/** The login gate (tinyauth) in production; unset in local dev, where there is no login. */
export const AUTH_URL: string = import.meta.env.VITE_AUTH_URL || '';
export const SAUDE_URL = import.meta.env.VITE_SAUDE_URL || 'http://localhost:5180';

// Iframe URL per embedded app — used to derive the postMessage target origin
// for hub → iframe relays (utils/origin.ts targetOriginFor()).
export const APP_URLS: Record<AppId, string> = {
  goals: GOALS_URL,
  finance: FINANCE_URL,
  investment: INVESTMENT_URL,
  events: EVENTS_APP_URL,
  fitness: FITNESS_URL,
  saude: SAUDE_URL,
};
