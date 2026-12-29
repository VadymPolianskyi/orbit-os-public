// This app's strings, in English and Portuguese. Use `t('area.key')` while rendering;
// the app root re-mounts its tree when the language changes (see App.tsx).
// To add an area: create dict/<area>.ts with defineDict(...) and register it below.
import { makeT } from './lang';
import common from './dict/common';
import ai from './dict/ai';
import sync from './dict/sync';
import b_forms from './dict/b-forms';
import b_taxes from './dict/b-taxes';
import b_shopping from './dict/b-shopping';
import b_debts from './dict/b-debts';
import b_categories from './dict/b-categories';
import b_spending from './dict/b-spending';
import b_payments from './dict/b-payments';
import b_templates from './dict/b-templates';
import b_report from './dict/b-report';
import b_backup from './dict/b-backup';
import b_dates from './dict/b-dates';
import a_garage from './dict/a-garage';
import a_caixinhas from './dict/a-caixinhas';
import a_budget from './dict/a-budget';
import a_insights from './dict/a-insights';
import a_dashboard from './dict/a-dashboard';
import a_savings from './dict/a-savings';
import a_layout from './dict/a-layout';
import b_ledger from './dict/b-ledger';
import a_wallet from './dict/a-wallet';
import a_refund from './dict/a-refund';
import c_planning from './dict/c-planning';
import c_advisor from './dict/c-advisor';
import c_limits from './dict/c-limits';
import c_projects from './dict/c-projects';
import c_foreign_wallet from './dict/c-foreign-wallet';

export const DICT_PARTS = { common, ai, sync, b_dates, a_garage, a_caixinhas, a_budget, a_insights, a_dashboard, a_savings, a_layout, b_backup, b_report, b_templates, b_payments, b_spending, b_categories, b_debts, b_shopping, b_taxes, b_forms, b_ledger, a_wallet, a_refund, c_planning, c_advisor, c_limits, c_projects, c_foreign_wallet };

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
