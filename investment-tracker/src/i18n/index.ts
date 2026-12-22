// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import b_signals from './dict/b-signals';
import b_misc2 from './dict/b-misc2';
import common from './dict/common';
import ai from './dict/ai';
import advisor from './dict/c-advisor';
import sync from './dict/sync';
import aCats from './dict/a-cats';
import aLayout from './dict/a-layout';
import aPlan from './dict/a-plan';
import aWallets from './dict/a-wallets';
import aDashboard from './dict/a-dashboard';
import aAssets from './dict/a-assets';
import aClassPage from './dict/a-classPage';
import bLabels from './dict/b-labels';
import bTx from './dict/b-tx';
import bIncome from './dict/b-income';
import bSettings from './dict/b-settings';
import bDividends from './dict/b-dividends';
import bMisc from './dict/b-misc';

export const DICT_PARTS = { common, ai, advisor, sync, aCats, aLayout, aPlan, aWallets, aDashboard, aAssets, aClassPage, bLabels, bTx, bIncome, bSettings, bDividends, bMisc, b_misc2, b_signals };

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
