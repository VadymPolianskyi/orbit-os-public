// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import common from './dict/common';
import shell from './dict/shell';
import home from './dict/home';
import insights from './dict/insights';
import backup from './dict/backup';

export const DICT_PARTS = { common, shell, home, insights, backup };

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
