// i18n-ignore-file — the strings here are stored values (AssetDef.sector, reference tables), never shown
// as is: their names on screen come from instrumentLabel / sectorLabel / cryptoCategoryLabel (dict/a-cats.ts).
import type { AssetDef, AssetClass } from '../types';
import { t, type TKey } from '../i18n';

/**
 * Classes offered the richer asset-detail treatment: bilingual (EN/UA)
 * description, a reference-link list, and an automatic "latest news" card
 * (see AssetForm.tsx, AssetDetailPage.tsx, assetNews.ts). Every other class
 * (Cash, Metals, Land, UA, Debt) is a wallet balance or a manual holding, not
 * a researchable instrument with its own news/filings/whitepaper worth
 * fetching or linking.
 */
export const RICH_DETAIL_CLASSES: AssetClass[] = ['Stock', 'Crypto'];

export function hasRichDetail(assetClass: AssetClass): boolean {
  return RICH_DETAIL_CLASSES.includes(assetClass);
}

/**
 * What kind of instrument something is, independent of which sector it's
 * exposed to — "is this a stock or a FII?" is a different question from
 * "is this healthcare or banking?", and a portfolio view wants both.
 */
export type InstrumentType = 'Stock' | 'FII' | 'ETF' | 'Bond' | 'Fund' | 'Cash' | 'Other';

export const INSTRUMENT_TYPES: InstrumentType[] = ['Stock', 'FII', 'ETF', 'Bond', 'Fund', 'Cash', 'Other'];

// A currency sitting inside a brokerage is an uninvested sweep, not a holding
// of the same kind as the securities around it — worth its own group so it
// never reads as part of the equity allocation.
const CURRENCY_SYMBOLS = new Set(['USD', 'BRL', 'EUR', 'CHF', 'UAH', 'USDT']);

/**
 * Sector/strategy label. Mostly GICS-style for equities, but FIIs carry their
 * own mandate instead (Logistics / Malls / Paper…) — for a Brazilian real
 * estate fund "Real Estate" is a tautology, while the mandate is the thing
 * actually worth seeing.
 */
export const SECTORS = [
  'Financials',
  'Health Care',
  'Technology',
  'Communication',
  'Consumer Discretionary',
  'Consumer Staples',
  'Energy',
  'Utilities',
  'Materials',
  'Industrials',
  'Real Estate',
  // FII mandates
  'Logistics',
  'Offices',
  'Malls',
  'Retail Properties',
  'Paper (CRI)',
  'Fund of Funds',
  // Funds / fixed income / commodities
  'Broad Equity',
  'Fixed Income',
  'Government',
  'Commodity',
  'Multimarket',
] as const;

interface Category {
  instrument: InstrumentType;
  sector?: string;
}

/**
 * Reference classifications for the tickers actually held here. Deliberately
 * omits anything ambiguous (a bare "KYIV", or a ticker that maps to more than
 * one real listing) rather than guessing — those fall through to the shape
 * heuristic below and read as "—", which is a prompt to set it explicitly on
 * the asset rather than a wrong label presented as fact.
 */
const KNOWN: Record<string, Category> = {
  // ── B3 · FIIs (Brazilian listed real estate funds) ────────────────────────
  CPTS11: { instrument: 'FII', sector: 'Paper (CRI)' },
  KNCR11: { instrument: 'FII', sector: 'Paper (CRI)' },
  HGLG11: { instrument: 'FII', sector: 'Logistics' },
  LVBI11: { instrument: 'FII', sector: 'Logistics' },
  VILG11: { instrument: 'FII', sector: 'Logistics' },
  XPLG11: { instrument: 'FII', sector: 'Logistics' },
  PVBI11: { instrument: 'FII', sector: 'Offices' },
  XPML11: { instrument: 'FII', sector: 'Malls' },
  RBVA11: { instrument: 'FII', sector: 'Retail Properties' },
  RBFF11: { instrument: 'FII', sector: 'Fund of Funds' },

  // ── B3 · 11-suffixed but NOT real estate (the heuristic would misfile these)
  TAEE11: { instrument: 'Stock', sector: 'Utilities' }, // Taesa unit (ON+PN), power transmission
  JURO11: { instrument: 'Fund', sector: 'Fixed Income' }, // infrastructure debentures
  KDIF11: { instrument: 'Fund', sector: 'Fixed Income' }, // Kinea infra debentures
  B5P211: { instrument: 'ETF', sector: 'Fixed Income' }, // IMA-B 5 (short IPCA-linked govt)

  // ── B3 · equities ─────────────────────────────────────────────────────────
  BBAS3: { instrument: 'Stock', sector: 'Financials' }, // Banco do Brasil
  BBDC4: { instrument: 'Stock', sector: 'Financials' }, // Bradesco
  ITUB4: { instrument: 'Stock', sector: 'Financials' }, // Itaú Unibanco
  WIZC3: { instrument: 'Stock', sector: 'Financials' }, // Wiz, insurance broking
  FLRY3: { instrument: 'Stock', sector: 'Health Care' }, // Fleury, diagnostics
  CMIG4: { instrument: 'Stock', sector: 'Utilities' }, // Cemig
  EGIE3: { instrument: 'Stock', sector: 'Utilities' }, // Engie Brasil
  PRIO3: { instrument: 'Stock', sector: 'Energy' }, // Prio (ex-PetroRio)
  VALE3: { instrument: 'Stock', sector: 'Materials' }, // Vale, mining
  WEGE3: { instrument: 'Stock', sector: 'Industrials' }, // WEG, electric motors
  KEPL3: { instrument: 'Stock', sector: 'Industrials' }, // Kepler Weber, grain storage
  FIQE3: { instrument: 'Stock', sector: 'Communication' }, // Unifique, telecom
  AZZA3: { instrument: 'Stock', sector: 'Consumer Discretionary' }, // Azzas 2154
  LJQQ3: { instrument: 'Stock', sector: 'Consumer Discretionary' }, // Lojas Quero-Quero
  GMAT3: { instrument: 'Stock', sector: 'Consumer Staples' }, // Grupo Mateus, food retail
  SLCE3: { instrument: 'Stock', sector: 'Consumer Staples' }, // SLC Agrícola
  SOJA3: { instrument: 'Stock', sector: 'Consumer Staples' }, // Boa Safra, seeds

  // ── B3 · government bonds & funds ─────────────────────────────────────────
  'TESOURO IPCA 2050': { instrument: 'Bond', sector: 'Government' },
  'TESOURO IPCA 2060': { instrument: 'Bond', sector: 'Government' },
  'Tesouro SELIC': { instrument: 'Bond', sector: 'Government' },
  'Kinea Atlas': { instrument: 'Fund', sector: 'Multimarket' },

  // ── US / international · equities ─────────────────────────────────────────
  AAPL: { instrument: 'Stock', sector: 'Technology' },
  MSFT: { instrument: 'Stock', sector: 'Technology' },
  NVDA: { instrument: 'Stock', sector: 'Technology' },
  META: { instrument: 'Stock', sector: 'Communication' },
  KO: { instrument: 'Stock', sector: 'Consumer Staples' },
  V: { instrument: 'Stock', sector: 'Financials' },
  WFC: { instrument: 'Stock', sector: 'Financials' },
  NU: { instrument: 'Stock', sector: 'Financials' }, // Nu Holdings
  UBER: { instrument: 'Stock', sector: 'Industrials' },
  'HEI.A': { instrument: 'Stock', sector: 'Industrials' }, // HEICO, aerospace
  BYD: { instrument: 'Stock', sector: 'Consumer Discretionary' },

  // ── US / international · ETFs ─────────────────────────────────────────────
  VOO: { instrument: 'ETF', sector: 'Broad Equity' },
  VTI: { instrument: 'ETF', sector: 'Broad Equity' },
  VWRA: { instrument: 'ETF', sector: 'Broad Equity' },
  QQQ: { instrument: 'ETF', sector: 'Broad Equity' },
  QQQM: { instrument: 'ETF', sector: 'Broad Equity' },
  IJT: { instrument: 'ETF', sector: 'Broad Equity' },
  EXUS: { instrument: 'ETF', sector: 'Broad Equity' },
  IRBO: { instrument: 'ETF', sector: 'Technology' },
  IYH: { instrument: 'ETF', sector: 'Health Care' },
  TLT: { instrument: 'ETF', sector: 'Fixed Income' },
  SHY: { instrument: 'ETF', sector: 'Fixed Income' },
  AGGU: { instrument: 'ETF', sector: 'Fixed Income' },
  GLD: { instrument: 'ETF', sector: 'Commodity' },
  WEAT: { instrument: 'ETF', sector: 'Commodity' },
};

/**
 * Instrument type inferred from ticker shape, for symbols not in the table
 * above. B3 codes are strictly formatted: a bare number suffix says what the
 * listing is — 3 (ON) / 4 (PN) are shares, 11 is a fund unit, overwhelmingly a
 * FII for a retail portfolio. Only ever a fallback; every 11-suffixed listing
 * here that ISN'T a FII is named explicitly above so it wins over this.
 */
function inferInstrument(symbol: string): InstrumentType {
  if (CURRENCY_SYMBOLS.has(symbol)) return 'Cash';
  if (/^tesouro/i.test(symbol)) return 'Bond';
  if (/11B?$/.test(symbol)) return 'FII';
  if (/[345]$/.test(symbol)) return 'Stock';
  return 'Other';
}

/**
 * An asset's instrument type and sector. An explicit value stored on the asset
 * always wins, so anything mislabelled (or simply unknown) can be corrected in
 * Wallets & Assets and stays corrected.
 */
export function classifyAsset(asset: AssetDef): { instrument: InstrumentType; sector?: string } {
  const known = KNOWN[asset.symbol];
  return {
    instrument: asset.instrument ?? known?.instrument ?? inferInstrument(asset.symbol),
    sector: asset.sector ?? known?.sector,
  };
}

/** Display order for grouped tables — broad equity first, cash-like last. */
export const INSTRUMENT_ORDER: InstrumentType[] = ['Stock', 'FII', 'ETF', 'Fund', 'Bond', 'Cash', 'Other'];

const INSTRUMENT_KEYS: Record<InstrumentType, TKey> = {
  Stock: 'cats.instrument.Stock',
  FII: 'cats.instrument.FII',
  ETF: 'cats.instrument.ETF',
  Fund: 'cats.instrument.Fund',
  Bond: 'cats.instrument.Bond',
  Cash: 'cats.instrument.Cash',
  Other: 'cats.instrument.Other',
};

/** An instrument type's name on screen, in the current language. */
export function instrumentLabel(type: InstrumentType): string {
  return t(INSTRUMENT_KEYS[type] ?? 'cats.instrument.Other');
}

/**
 * Same names as a record, for callers that index it. Each entry is a getter, so the
 * text is looked up in the current language when read, never at module load.
 */
export const INSTRUMENT_LABELS: Readonly<Record<InstrumentType, string>> = INSTRUMENT_TYPES.reduce(
  (o, type) => Object.defineProperty(o, type, { get: () => instrumentLabel(type), enumerable: true }),
  {} as Record<InstrumentType, string>,
);

const SECTOR_KEYS: Record<(typeof SECTORS)[number], TKey> = {
  Financials: 'cats.sector.financials',
  'Health Care': 'cats.sector.healthCare',
  Technology: 'cats.sector.technology',
  Communication: 'cats.sector.communication',
  'Consumer Discretionary': 'cats.sector.consumerDiscretionary',
  'Consumer Staples': 'cats.sector.consumerStaples',
  Energy: 'cats.sector.energy',
  Utilities: 'cats.sector.utilities',
  Materials: 'cats.sector.materials',
  Industrials: 'cats.sector.industrials',
  'Real Estate': 'cats.sector.realEstate',
  Logistics: 'cats.sector.logistics',
  Offices: 'cats.sector.offices',
  Malls: 'cats.sector.malls',
  'Retail Properties': 'cats.sector.retailProperties',
  'Paper (CRI)': 'cats.sector.paperCri',
  'Fund of Funds': 'cats.sector.fundOfFunds',
  'Broad Equity': 'cats.sector.broadEquity',
  'Fixed Income': 'cats.sector.fixedIncome',
  Government: 'cats.sector.government',
  Commodity: 'cats.sector.commodity',
  Multimarket: 'cats.sector.multimarket',
};

/**
 * A sector's name on screen. The stored value stays English; one the person typed
 * themselves (not in SECTORS) is their own text and is shown as is.
 */
export function sectorLabel(sector: string): string {
  const key = SECTOR_KEYS[sector as (typeof SECTORS)[number]];
  return key ? t(key) : sector;
}

/** Chart color per instrument type — e.g. so a stacked dividends chart can
 * show FII vs. Stock dominance at a glance instead of lumping both into one
 * "Stock"-class color. Stock matches CLASS_COLORS.Stock for visual continuity
 * with the rest of the app; the others are picked to stay distinct from it. */
export const INSTRUMENT_COLORS: Record<InstrumentType, string> = {
  Stock: '#3b82f6',
  FII: '#f59e0b',
  ETF: '#8b5cf6',
  Fund: '#06b6d4',
  Bond: '#84cc16',
  Cash: '#10b981',
  Other: '#6b7280',
};
