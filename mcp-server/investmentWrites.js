// Investments (shared document): holdings, and the changes ChatGPT may make, mirroring
// investment-tracker's assetStore / transactionStore. Values are USD, like the app.

const { InputError } = require('./data');

const st = (doc, key) => doc?.[key]?.state || {};
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
let counter = 0;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}mcp${counter++}`;
const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : undefined);

const CLASSES = ['Crypto', 'Stock', 'Cash', 'Metals', 'Land', 'UA', 'Debt'];
const INSTRUMENTS = ['Stock', 'FII', 'ETF', 'Bond', 'Fund', 'Cash', 'Other'];
const TYPES = ['Deposit', 'Withdraw', 'Buy', 'Sell', 'Interest', 'Staking Reward', 'Dividend', 'Comission', 'Rebalance-In', 'Rebalance-Out'];
const SIGN = { Deposit: 1, Buy: 1, Interest: 1, 'Staking Reward': 1, Dividend: 1, 'Rebalance-In': 1, Withdraw: -1, Sell: -1, Comission: -1, 'Rebalance-Out': -1 };

function slice(data, key, list) {
  data[key] ||= { state: { [list]: [] }, version: 1 };
  const s = data[key].state;
  s[list] ||= [];
  return s;
}
const assetsState = (data) => slice(data, 'investment-assets', 'assets');
const txState = (data) => slice(data, 'investment-transactions', 'transactions');

function assetView(a) {
  return compact({
    id: a.id,
    symbol: a.symbol,
    assetClass: a.assetClass,
    instrument: a.instrument,
    sector: a.sector,
    currentPriceUSD: a.currentPrice,
    description: a.description,
    descriptionEn: a.descriptionEn,
    descriptionUa: a.descriptionUa,
    references: a.references?.length ? a.references : undefined,
  });
}

/** Every asset with all its write-ups and links (investment_reference shows a short list). */
function investmentAssets(doc, { assetId, assetClass } = {}) {
  const list = (st(doc, 'investment-assets').assets || [])
    .filter((a) => (!assetId || a.id === assetId) && (!assetClass || a.assetClass === assetClass))
    .map(assetView);
  return {
    note:
      'Stock and Crypto pages show descriptionEn / descriptionUa (English, Ukrainian) and references (links); every other class shows description. ' +
      'currentPriceUSD is the hand-kept price (live quotes: market_quote).',
    assets: list,
  };
}

/**
 * Quantity held per asset (and per wallet), from the transaction log: Buy, Deposit, Interest,
 * Staking Reward, Dividend (the cash received) and Rebalance-In add; Sell, Withdraw, Comission
 * and Rebalance-Out take away. Cost = USD spent on Buys minus the cost share of what was sold.
 */
function investmentHoldings(doc, { assetClass, walletId } = {}) {
  const assets = new Map((st(doc, 'investment-assets').assets || []).map((a) => [a.id, a]));
  const wallets = new Map((st(doc, 'investment-wallets').wallets || []).map((w) => [w.id, w.name]));
  const tx = [...(st(doc, 'investment-transactions').transactions || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const pos = new Map();
  for (const t of tx) {
    if (assetClass && t.assetClass !== assetClass) continue;
    if (walletId && t.walletId !== walletId) continue;
    const p = pos.get(t.assetId) || { qty: 0, cost: 0, bought: 0, wallets: new Map(), last: t.date };
    const q = (SIGN[t.transactionType] || 0) * (Number(t.amount) || 0);
    if (t.transactionType === 'Buy') {
      p.cost += t.amount * t.rate;
      p.bought += t.amount;
    } else if (t.transactionType === 'Sell' && p.qty > 0) {
      p.cost -= p.cost * Math.min(1, t.amount / p.qty);
    }
    p.qty += q;
    p.wallets.set(t.walletId, (p.wallets.get(t.walletId) || 0) + q);
    p.last = t.date;
    pos.set(t.assetId, p);
  }
  const rows = [];
  for (const [id, p] of pos) {
    if (Math.abs(p.qty) < 1e-9) continue;
    const a = assets.get(id) || {};
    const value = a.currentPrice !== undefined ? p.qty * a.currentPrice : undefined;
    rows.push(
      compact({
        assetId: id,
        symbol: a.symbol,
        assetClass: a.assetClass,
        quantity: round(p.qty, 8),
        avgCostUSD: p.bought && p.qty > 0 && p.cost > 0 ? round(p.cost / p.qty, 4) : undefined,
        costUSD: p.cost > 0 ? round(p.cost) : undefined,
        priceUSD: a.currentPrice,
        valueUSD: round(value),
        gainUSD: value !== undefined && p.cost > 0 ? round(value - p.cost) : undefined,
        lastTransaction: p.last,
        byWallet: [...p.wallets].filter(([, q]) => Math.abs(q) > 1e-9).map(([w, q]) => ({ wallet: wallets.get(w) || w, walletId: w, quantity: round(q, 8) })),
      })
    );
  }
  rows.sort((x, y) => (y.valueUSD || 0) - (x.valueUSD || 0));
  return {
    note:
      'Computed from the transaction log; valueUSD uses the hand-kept price (may be stale, the app refreshes live prices itself; use market_quote for now). ' +
      'Cash assets hold the money; cost is average cost after sells.',
    holdings: rows,
  };
}

function checkRefs(refs) {
  for (const r of refs || []) {
    if (!/^https?:\/\//i.test(r.url)) throw new InputError(`reference "${r.label}" needs an http(s) url`);
  }
}

function addAsset(data, { symbol, assetClass, currentPriceUSD, description, descriptionEn, descriptionUa, references, instrument, sector }) {
  const s = assetsState(data);
  const sym = symbol.trim();
  if (s.assets.some((a) => a.symbol.toLowerCase() === sym.toLowerCase() && a.assetClass === assetClass)) {
    throw new InputError(`${sym} (${assetClass}) already exists: update it instead`);
  }
  checkRefs(references);
  const a = compact({ id: newId(), symbol: sym, assetClass, currentPrice: currentPriceUSD, description, descriptionEn, descriptionUa, references, instrument, sector });
  s.assets.push(a);
  return { added: assetView(a) };
}

/**
 * Description, links, classification or price. `references` replaces the list; addReferences
 * appends (a link already there by url is skipped). null clears a field.
 */
function updateAsset(data, { assetId, addReferences, ...patch }) {
  const a = assetsState(data).assets.find((x) => x.id === assetId);
  if (!a) throw new InputError(`no asset with id "${assetId}" (investment_assets lists them)`);
  const map = { currentPriceUSD: 'currentPrice' };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const key = map[k] || k;
    if (key === 'references') checkRefs(v || []);
    if (v === null || v === '' || (Array.isArray(v) && !v.length)) delete a[key];
    else a[key] = typeof v === 'string' ? v.trim() : v;
  }
  if (addReferences?.length) {
    checkRefs(addReferences);
    const have = new Set((a.references || []).map((r) => r.url));
    a.references = [...(a.references || []), ...addReferences.filter((r) => !have.has(r.url))];
  }
  if (a.symbol !== undefined && !a.symbol) throw new InputError('symbol cannot be empty');
  return { updated: assetView(a) };
}

/** One transaction leg, the way the app's form books it without auto-settle. */
function addTransaction(data, { date, transactionType, assetId, walletId, amount, rateUSD, currency = 'USD', note, sourceAssetId, caixinhaId }) {
  const asset = (st(data, 'investment-assets').assets || []).find((a) => a.id === assetId);
  if (!asset) throw new InputError(`no asset with id "${assetId}" (investment_assets lists them)`);
  const wallet = (st(data, 'investment-wallets').wallets || []).find((w) => w.id === walletId);
  if (!wallet) throw new InputError(`no wallet with id "${walletId}" (investment_reference lists them)`);
  if (caixinhaId && !(wallet.caixinhas || []).some((c) => c.id === caixinhaId)) throw new InputError(`wallet ${wallet.name} has no caixinha "${caixinhaId}"`);
  if (transactionType === 'Dividend') {
    if (!sourceAssetId || !(st(data, 'investment-assets').assets || []).some((a) => a.id === sourceAssetId)) {
      throw new InputError('a Dividend needs sourceAssetId, the asset that paid it (assetId is the cash received)');
    }
  } else if (sourceAssetId) throw new InputError('sourceAssetId is only for a Dividend');
  const t = compact({ id: newId(), date, transactionType, assetClass: asset.assetClass, walletId, caixinhaId, assetId, amount, rate: rateUSD, currency, note: note?.trim(), sourceAssetId });
  txState(data).transactions.push(t);
  return {
    added: compact({ ...t, asset: asset.symbol, wallet: wallet.name, valueUSD: round(amount * rateUSD) }),
    note: transactionType === 'Buy' || transactionType === 'Sell' ? 'Only this leg was booked: the app\'s form also books the cash leg (and a commission) when auto-settle is on; add those too if the money moved inside the portfolio.' : undefined,
  };
}

function deleteTransaction(data, { transactionId }) {
  const s = txState(data);
  const t = s.transactions.find((x) => x.id === transactionId);
  if (!t) throw new InputError(`no transaction with id "${transactionId}"`);
  if (t.linkGroupId) throw new InputError('this transaction is linked to its cash/commission legs: delete it in the app, which keeps them together');
  s.transactions = s.transactions.filter((x) => x !== t);
  return { deleted: t };
}

module.exports = { CLASSES, INSTRUMENTS, TYPES, investmentAssets, investmentHoldings, addAsset, updateAsset, addTransaction, deleteTransaction };
