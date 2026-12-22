// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import pages from './dict/pages';
import progress from './dict/progress';
import goals from './dict/goals';
import body from './dict/body';
import exp from './dict/exp';
import health from './dict/health';
import goalsU from './dict/goalsU';
import layout from './dict/layout';
import common from './dict/common';
import ai from './dict/ai';
import coach from './dict/coach';
import sync from './dict/sync';
import food from './dict/food';
import workouts from './dict/workouts';
import settings from './dict/settings';
import dates from './dict/dates';

export const DICT_PARTS = { common, ai, coach, sync, food, workouts, settings, dates, layout, goalsU, health, exp, body, goals, progress, pages };

const parts = Object.values(DICT_PARTS);
type Parts = (typeof DICT_PARTS)[keyof typeof DICT_PARTS];
type Merge<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;
type En = Merge<Parts['en']>;

export const dicts = {
  en: Object.assign({}, ...parts.map((p) => p.en)) as En,
  pt: Object.assign({}, ...parts.map((p) => p.pt)) as Record<keyof En, string>,
};

export type TKey = keyof En & string;
export const t = makeT<TKey>(dicts);
export { useLang, getLang, setLang, locale } from './lang';
