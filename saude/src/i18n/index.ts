// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import common from './dict/common';
import ai from './dict/ai';
import ask from './dict/ask';
import nav from './dict/nav';
import feel from './dict/feel';
import alert from './dict/alert';
import sym from './dict/sym';
import chip from './dict/chip';
import det from './dict/det';
import st from './dict/st';
import cab from './dict/cab';
import add from './dict/add';
import exp from './dict/exp';
import rev from './dict/rev';
import rec from './dict/rec';
import hist from './dict/hist';
import doc from './dict/doc';
import set from './dict/set';
import general from './dict/general';
import notif from './dict/notif';
import err from './dict/err';
import adv from './dict/adv';

export const DICT_PARTS = { common, ai, ask, nav, feel, alert, sym, chip, det, st, cab, add, exp, rev, rec, hist, doc, set, general, notif, err, adv };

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

// Saúde: text Gemini wrote is stored in every language on the data (LocalizedText, which
// also keeps a Ukrainian copy); show the one for the UI language.
import { useLang as useUiLang, locale as uiLocale, getLang as uiLang } from './lang';
import type { LocalizedText } from '../types';

export type StringKey = TKey;

/** A content string Gemini wrote, in the UI language. */
export function tl(text: LocalizedText | undefined, lang: keyof LocalizedText = uiLang()): string {
  if (!text) return '';
  return text[lang] || text.pt || text.en || text.uk || '';
}

/** `t`, `tl`, the language and its locale, for components (re-renders on a switch). */
export function useT() {
  const lang = useUiLang();
  return { t, tl: (text: LocalizedText | undefined) => tl(text, lang), lang, locale: uiLocale(lang) };
}
