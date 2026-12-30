// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import roadmap from './dict/roadmap';
import common from './dict/common';
import sync from './dict/sync';
import habits from './dict/habits';
import hobbies from './dict/hobbies';
import layout from './dict/layout';
import shared from './dict/shared';
import utils from './dict/utils';
import backup from './dict/backup';
import pages from './dict/pages';

export const DICT_PARTS = { common, sync, habits, hobbies, layout, shared, utils, backup, pages, roadmap };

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
