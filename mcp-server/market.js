// Public market data for ChatGPT's analysis: Banco Central do Brasil (SGS series and the
// Focus survey, no key) and Yahoo Finance quotes (the same source investment-tracker's
// /yahoo proxy uses). Nothing personal is sent: only series codes and ticker symbols.
// currencyRates: open.er-api.com, the rates finance-tracker itself uses (it has the hryvnia; Yahoo does not).
// Answers are cached for a while so a chat asking repeatedly doesn't hammer them.

const { InputError } = require('./data');

const SGS = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs';
const FOCUS = 'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais';
const FX = 'https://open.er-api.com/v6/latest/USD';
const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';

/** SGS series: code, unit, what it is. */
const SERIES = {
  selicTarget: { code: 432, unit: '% a.a.', what: 'Selic target set by Copom' },
  selicEffective: { code: 1178, unit: '% a.a.', what: 'Selic effective (over), annualised, daily' },
  cdi: { code: 4389, unit: '% a.a.', what: 'CDI annualised (base 252), daily' },
  ipcaMonth: { code: 433, unit: '% in the month', what: 'IPCA inflation, monthly' },
  ipca12m: { code: 13522, unit: '% in 12 months', what: 'IPCA inflation, 12-month' },
  igpmMonth: { code: 189, unit: '% in the month', what: 'IGP-M, monthly' },
  poupancaMonth: { code: 195, unit: '% in the month', what: 'Poupança yield for deposits made on the 1st' },
  usdBrl: { code: 1, unit: 'BRL per USD', what: 'Dollar PTAX (sell), daily' },
  eurBrl: { code: 21619, unit: 'BRL per EUR', what: 'Euro PTAX (sell), daily' },
};
const FOCUS_INDICATORS = ['Selic', 'IPCA', 'Câmbio', 'PIB Total'];

const brDate = (s) => {
  const [d, m, y] = s.split('/');
  return `${y}-${m}-${d}`;
};

function createMarket({ fetchJson, now = () => new Date(), ttlMs = 30 * 60 * 1000 }) {
  const cache = new Map();
  async function cached(key, load) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = await load();
    cache.set(key, { at: now(), value });
    return value;
  }
  const todayIso = () => now().toISOString().slice(0, 10);

  /** The last `n` published values, never a future date (432 is published ahead until the next Copom). */
  async function series(name, n) {
    const s = SERIES[name];
    const t = todayIso();
    // A date range, not /ultimos/N: some series (432) are published ahead to the next Copom,
    // so their "last N" would all be future dates. Monthly series need ~N months back.
    const br = (iso) => iso.split('-').reverse().join('/');
    const start = new Date(now() - (n + 3) * 31 * 86400000).toISOString().slice(0, 10);
    const rows = await cached(`sgs:${s.code}:${n}:${t}`, () => fetchJson(`${SGS}.${s.code}/dados?formato=json&dataInicial=${br(start)}&dataFinal=${br(t)}`));
    const past = (Array.isArray(rows) ? rows : [])
      .map((r) => ({ date: brDate(r.data), value: Number(r.valor) }))
      .filter((r) => r.date <= t && Number.isFinite(r.value));
    return past.slice(-n);
  }

  async function focus() {
    const out = {};
    for (const ind of FOCUS_INDICATORS) {
      const q = `$filter=${encodeURIComponent(`Indicador eq '${ind}' and baseCalculo eq 0`)}&$orderby=${encodeURIComponent('Data desc')}&$top=12&$format=json&$select=Indicador,Data,DataReferencia,Mediana`;
      const json = await cached(`focus:${ind}`, () => fetchJson(`${FOCUS}?${q}`));
      const rows = json?.value || [];
      const latest = rows[0]?.Data;
      out[ind] = {
        surveyDate: latest,
        medianByYear: Object.fromEntries(rows.filter((r) => r.Data === latest).map((r) => [r.DataReferencia, r.Mediana]).sort()),
      };
    }
    return out;
  }

  async function rates({ history = 1 } = {}) {
    const n = Math.min(Math.max(history, 1), 24);
    const result = {};
    const errors = [];
    for (const name of Object.keys(SERIES)) {
      try {
        const rows = await series(name, n);
        result[name] = { ...SERIES[name], latest: rows.at(-1), history: n > 1 ? rows : undefined };
        delete result[name].code;
      } catch (err) {
        errors.push(`${name}: ${err.message}`);
      }
    }
    let expectations;
    try {
      expectations = await focus();
    } catch (err) {
      errors.push(`focus: ${err.message}`);
    }
    return {
      note:
        'Official figures from Banco Central do Brasil (SGS) and its weekly Focus survey (market median forecasts, year-end values; Câmbio in BRL per USD, PIB in % growth). ' +
        'CDI-linked yields: e.g. a CDB at 110% of CDI earns 1.1 × cdi a year before income tax (tax_reference). Real rate ≈ (1+selic)/(1+ipca12m) − 1.',
      asOf: todayIso(),
      rates: result,
      focusExpectations: expectations,
      errors: errors.length ? errors : undefined,
      sources: ['https://www.bcb.gov.br/estatisticas/sgs', 'https://www.bcb.gov.br/publicacoes/focus'],
    };
  }

  async function quote({ symbols, range = '1mo' }) {
    const out = [];
    for (const raw of symbols) {
      const sym = raw.trim().toUpperCase();
      if (!/^[A-Z0-9.\-=^]{1,20}$/.test(sym)) throw new InputError(`"${raw}" is not a ticker symbol`);
      try {
        const json = await cached(`y:${sym}:${range}`, () => fetchJson(`${YAHOO}/${encodeURIComponent(sym)}?range=${range}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } }));
        const r = json?.chart?.result?.[0];
        if (!r) throw new Error(json?.chart?.error?.description || 'no data');
        const m = r.meta || {};
        const closes = (r.indicators?.quote?.[0]?.close || []).filter((x) => Number.isFinite(x));
        const first = closes[0];
        out.push({
          symbol: sym,
          name: m.longName || m.shortName,
          currency: m.currency,
          exchange: m.fullExchangeName || m.exchangeName,
          type: m.instrumentType,
          price: m.regularMarketPrice,
          at: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : undefined,
          [`change_${range}_pct`]: first && m.regularMarketPrice ? Math.round((m.regularMarketPrice / first - 1) * 10000) / 100 : undefined,
          high52w: m.fiftyTwoWeekHigh,
          low52w: m.fiftyTwoWeekLow,
        });
      } catch (err) {
        out.push({ symbol: sym, error: err.message });
      }
    }
    return {
      note: 'Yahoo Finance quotes, may be delayed ~15 min. B3 tickers end in .SA (PETR4.SA), crypto in -USD (BTC-USD), currencies like USDBRL=X.',
      quotes: out,
    };
  }

  /** Reais per 1 unit of each currency asked for, or null when the source is down (finance-tracker utils/fxRates.ts). */
  async function currencyRates(currencies) {
    try {
      const perUsd = (await cached('fx', async () => {
        const json = await fetchJson(FX);
        if (!(json?.rates?.BRL > 0)) throw new Error('no BRL rate');
        return json;
      })).rates;
      return Object.fromEntries(currencies.filter((c) => perUsd[c] > 0).map((c) => [c, perUsd.BRL / perUsd[c]]));
    } catch {
      return null;
    }
  }

  return { rates, quote, currencyRates };
}

// ── Tax rules (reference) ─────────────────────────────────────────────────
// A dated summary for a Brazilian tax resident individual (pessoa física). Rules change:
// ChatGPT is told to check the sources (or the web) before relying on a figure.

const TAX_REFERENCE = {
  asOf: '2026-12',
  note:
    'Summary for a Brazilian tax-resident individual, as known in December 2026. Not tax advice: rules change (watch for new laws and Receita Federal normative instructions); ' +
    'check the sources, or search the web, before relying on a figure, and see an accountant for real decisions.',
  incomeTax: {
    salaryAndPF:
      'Monthly progressive table (7.5%–27.5%). From 2026 (Lei 15.270/2025) monthly income up to R$5,000 is in effect exempt, with a reduction phasing out up to R$7,350; ' +
      'a minimum tax (IRPFM) of up to 10% applies to total income above R$600k/year, reaching 10% at R$1.2M.',
    simplesNacional:
      'Freelance income through a company in Simples Nacional pays the monthly DAS on revenue; the rate is progressive on the last 12 months\' revenue (Anexo III/V; Fator R ≥ 28% payroll moves Anexo V services to Anexo III). ' +
      'Finança tracks this as the "Receita Federal" guia (finance_taxes).',
    dividendsBrazil:
      'From 2026, dividends a Brazilian company pays one individual above R$50,000 in a month are withheld at 10%; below that still exempt. Counted toward the IRPFM minimum tax.',
  },
  fixedIncome: {
    regressiveTable: { upTo180days: '22.5%', '181to360days': '20%', '361to720days': '17.5%', over720days: '15%' },
    appliesTo: 'CDB, RDB, LC, Tesouro Direto (Selic, IPCA+, Prefixado), non-incentivised debêntures, fixed-income and DI funds (funds also have come-cotas: May and November, 15% long-term / 20% short-term funds).',
    iof: 'IOF on redemptions within 30 days, regressive from 96% of the yield on day 1 to 0% on day 30.',
    exempt: 'LCI, LCA, CRI, CRA, incentivised debêntures (Lei 12.431), poupança: exempt for individuals. New LCI/LCA have minimum terms set by CMN (e.g. 9 months LCA, 12 months LCI since 2024).',
    custody: 'Tesouro Direto custody fee 0.20% a year (Tesouro Selic exempt up to R$10k).',
  },
  stocksBrazil: {
    swingTrade: '15% on net gains; exempt when total stock sales in the month are ≤ R$20,000 (stocks only, not ETFs/FIIs/BDRs).',
    dayTrade: '20% on net gains, no exemption; 1% withheld at source.',
    withholding: '0.005% "dedo-duro" on sales (swing).',
    losses: 'Losses offset future gains of the same kind (swing with swing, day trade with day trade), indefinitely.',
    payment: 'DARF code 6015, paid by the last business day of the month after the sale.',
    etfs: 'Equity ETFs 15% on gains (no R$20k exemption); fixed-income ETFs follow their own table.',
    bdrs: '15% on gains, no exemption; dividends taxed by the carnê-leão table / annual return.',
    jcp: 'Juros sobre capital próprio: 15% withheld (a 2025 proposal to raise it to 20% did not pass as of this date — check).',
  },
  fiis: {
    distributions: 'Exempt for individuals when the fund has ≥ 100 holders, is traded on an exchange, and the person holds < 10% of its quotas (Lei 14.754/2023 rules).',
    gains: '20% on gains from selling quotas, no monthly exemption; DARF code 6015.',
    fiagro: 'Same as FIIs.',
  },
  crypto: {
    inBrazil: 'Gains on sales by a Brazilian exchange or self-custody: exempt when total crypto sales in the month are ≤ R$35,000; above it, 15% to 22.5% progressive by gain size (15% up to R$5M). Declare monthly to Receita (IN 1888) when operating outside Brazilian exchanges above R$30k/month.',
    abroad: 'Crypto held on a foreign exchange counts as an asset abroad under Lei 14.754/2023 (15% annual, below). A 2025 provisional measure (MP 1303) proposing 17.5% flat lapsed in October 2025.',
  },
  foreignInvestments: {
    law: 'Lei 14.754/2023, since 1 January 2024.',
    rule: '15% a year on realised gains, dividends and interest from financial assets abroad (US stocks, ETFs, foreign bank interest), declared and paid in the annual return (DIRPF, due by May). Losses abroad offset gains abroad in the same and later years.',
    fx: 'Converted to BRL at the PTAX of the date received/paid. FX gain on foreign currency held in a deposit account (not invested) is exempt.',
    foreignTaxCredit: 'Tax withheld abroad can be credited when the country has a treaty or reciprocity. The US has no treaty with Brazil but reciprocity is accepted, so the 30% US dividend withholding is usually creditable (up to the Brazilian 15%).',
    offshoreEntities: 'Controlled offshore companies: profits taxed yearly at 15% (unless it is an operating company), trusts are transparent.',
  },
  usSpecific: {
    dividendWithholding: '30% withheld on US-source dividends for a Brazilian resident (no US–Brazil treaty); capital gains on US stocks are not taxed by the US for non-residents.',
    estateTax: 'US estate tax applies to US-situs assets (US stocks, US-domiciled ETFs) of a non-resident above US$60,000, up to 40%. Irish-domiciled UCITS ETFs avoid it and have 15% dividend withholding at the fund level.',
    forms: 'W-8BEN with the broker, renewed every 3 years.',
  },
  declaration: {
    annualReturn: 'DIRPF due by the end of May for the previous year; every asset is declared at cost (Bens e Direitos), not market value.',
    cbe: 'Banco Central CBE declaration of assets abroad when they total US$1 million or more on 31 December.',
  },
  sources: [
    'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda',
    'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/lei/l14754.htm',
    'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15270.htm',
    'https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/tributos/irpf-imposto-de-renda-pessoa-fisica',
    'https://www.tesourodireto.com.br/',
  ],
};

function taxReference({ topic } = {}) {
  if (!topic) return TAX_REFERENCE;
  const key = Object.keys(TAX_REFERENCE).find((k) => k.toLowerCase() === topic.toLowerCase());
  if (!key) throw new InputError(`topic is one of ${Object.keys(TAX_REFERENCE).filter((k) => typeof TAX_REFERENCE[k] === 'object' && !Array.isArray(TAX_REFERENCE[k])).join(', ')}`);
  return { asOf: TAX_REFERENCE.asOf, note: TAX_REFERENCE.note, [key]: TAX_REFERENCE[key], sources: TAX_REFERENCE.sources };
}

module.exports = { createMarket, taxReference, SERIES, TAX_REFERENCE };
