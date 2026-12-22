// Investments setup and linked trades in the shared document, mirroring investment-tracker:
// walletStore, stakingStore, incomeStore, TransactionForm's auto-settle legs, the transfer
// between wallets or caixinhas, and SalaryReceiptListener. Values are USD.

const { InputError, st, round, compact, newId, slice, byId, patch, need } = require('./lib');
const iw = require('./investmentWrites');

const CURRENCIES = ['USD', 'BRL', 'EUR', 'CHF', 'UAH'];
const CURRENCY_SYMBOLS = new Set([...CURRENCIES, 'USDT']);
const STABLECOINS = new Set(['USDT', 'USDC', 'USDC(BNB)', 'USDC(OP)', 'DAI', 'BUSD', 'TUSD', 'FRAX', 'USD']);
const txs = (data) => slice(data, 'investment-transactions', { transactions: [] });
const walletsState = (data) => slice(data, 'investment-wallets', { wallets: [] });
const assetsOf = (data) => st(data, 'investment-assets').assets || [];
const findWallet = (data, id) => byId(walletsState(data).wallets, id, 'wallet', 'investment_reference');
const findAsset = (data, id) => byId(assetsOf(data), id, 'asset', 'investment_assets');

// ── Wallets and their caixinhas ───────────────────────────────────────────

function saveWallet(data, { walletId, name, defaultCurrency, hidden }) {
  const s = walletsState(data);
  if (name && s.wallets.some((w) => w.id !== walletId && w.name.toLowerCase() === name.trim().toLowerCase())) throw new InputError(`"${name}" already exists`);
  let w;
  if (walletId) w = findWallet(data, walletId);
  else {
    need({ name }, ['name'], 'wallet');
    s.wallets.push((w = { id: newId() }));
  }
  return { [walletId ? 'updated' : 'added']: patch(w, { name: name?.trim(), defaultCurrency, hidden }, ['name']) };
}

function saveCaixinha(data, { walletId, caixinhaId, name }) {
  const w = findWallet(data, walletId);
  const clean = name.trim();
  if ((w.caixinhas || []).some((c) => c.id !== caixinhaId && c.name.toLowerCase() === clean.toLowerCase())) throw new InputError(`${w.name} already has a caixinha "${clean}"`);
  if (caixinhaId) {
    const c = byId(w.caixinhas, caixinhaId, 'caixinha', 'investment_reference');
    c.name = clean;
    return { updated: c };
  }
  const c = { id: newId(), name: clean };
  w.caixinhas = [...(w.caixinhas || []), c];
  return { added: c, wallet: w.name };
}

// ── Trades with their cash, commission and stablecoin legs ────────────────

/** Books a Buy / Sell together with the money that moved inside the portfolio. */
function addTrade(data, { settleCash, usdPerCurrency, commission, stablecoinAssetId, stablecoinWalletId, ...input }) {
  const r = iw.addTransaction(data, input);
  if (!settleCash && !stablecoinAssetId) {
    if (commission) throw new InputError('commission goes with settleCash');
    return r;
  }
  const { transactionType: type, currency = 'USD' } = input;
  if (type !== 'Buy' && type !== 'Sell') throw new InputError('only a Buy or Sell is settled against cash');
  if (settleCash && stablecoinAssetId) throw new InputError('settle against cash or a stablecoin, not both');
  const t = txs(data).transactions.at(-1);
  t.linkGroupId = newId();
  const symbol = findAsset(data, t.assetId).symbol;
  const opposite = type === 'Buy' ? 'Sell' : 'Buy';
  const leg = (fields) => {
    const x = compact({ id: newId(), date: t.date, walletId: t.walletId, caixinhaId: t.caixinhaId, linkGroupId: t.linkGroupId, ...fields });
    txs(data).transactions.push(x);
    return x;
  };
  const legs = [];
  if (settleCash) {
    if (currency !== 'USD' && !usdPerCurrency) throw new InputError(`give usdPerCurrency, the dollars one ${currency} was worth`);
    const rate = currency === 'USD' ? 1 : usdPerCurrency;
    const cash = assetsOf(data).find((a) => a.assetClass === t.assetClass && a.symbol === currency);
    if (!cash) throw new InputError(`there is no ${currency} cash asset in class ${t.assetClass}: add it first, or book the trade without settleCash`);
    if (cash.id === t.assetId) throw new InputError('this asset is the cash itself');
    legs.push(leg({ transactionType: opposite, assetClass: cash.assetClass, assetId: cash.id, amount: (t.amount * t.rate) / rate, rate, currency, note: `Auto: funds ${type.toLowerCase()} of ${symbol}` }));
    if (commission) legs.push(leg({ transactionType: 'Comission', assetClass: cash.assetClass, assetId: cash.id, amount: commission, rate, currency, note: `Auto: commission for ${type.toLowerCase()} of ${symbol}` }));
  } else {
    const coin = findAsset(data, stablecoinAssetId);
    if (coin.assetClass !== 'Crypto' || !STABLECOINS.has(coin.symbol)) throw new InputError(`${coin.symbol} is not a stablecoin`);
    const x = leg({ transactionType: opposite, assetClass: 'Crypto', walletId: findWallet(data, stablecoinWalletId || t.walletId).id, assetId: coin.id, amount: t.amount * t.rate, rate: 1, currency: 'USD', note: `Auto: stablecoin ${type === 'Buy' ? 'funds' : 'proceeds'} for ${type.toLowerCase()} of ${symbol}` });
    if (stablecoinWalletId) delete x.caixinhaId;
    legs.push(x);
  }
  return { added: { ...r.added, linkGroupId: t.linkGroupId }, linkedLegs: legs };
}

const isAuto = (t) => (t.note || '').startsWith('Auto: ');

/** Edits a transaction; the legs booked with it follow its date, wallet, amount and price. */
function updateTransaction(data, { transactionId, rateUSD, ...input }) {
  const s = txs(data);
  const t = byId(s.transactions, transactionId, 'transaction', 'investment_transactions');
  const group = t.linkGroupId ? s.transactions.filter((x) => x.linkGroupId === t.linkGroupId && x !== t) : [];
  if (isAuto(t)) {
    const main = group.find((x) => !isAuto(x));
    if (main) throw new InputError(`this is a leg of trade ${main.id}: edit that one and its legs follow`);
  }
  const move = t.transactionType.startsWith('Rebalance');
  if (group.length) {
    const fixed = ['transactionType', 'assetId', ...(move ? ['walletId', 'caixinhaId'] : [])].filter((k) => input[k] !== undefined);
    if (fixed.length) throw new InputError(`${fixed.join(', ')} of a linked transaction can't change: delete it (all its legs go) and book it again`);
  }
  if (input.assetId) input.assetClass = findAsset(data, input.assetId).assetClass;
  if (input.sourceAssetId) findAsset(data, input.sourceAssetId);
  const wallet = findWallet(data, input.walletId || t.walletId);
  if (input.walletId && input.walletId !== t.walletId && input.caixinhaId === undefined) input.caixinhaId = null;
  if (input.caixinhaId) byId(wallet.caixinhas, input.caixinhaId, 'caixinha', 'investment_reference');
  const old = { value: t.amount * t.rate, walletId: t.walletId };
  patch(t, { ...input, rate: rateUSD, note: input.note?.trim?.() ?? input.note }, ['date', 'transactionType', 'assetId', 'walletId', 'amount', 'rate', 'currency']);
  if (t.transactionType === 'Dividend' ? !t.sourceAssetId : t.sourceAssetId) throw new InputError('sourceAssetId belongs to a Dividend, which needs it');
  for (const x of group) {
    x.date = t.date;
    if (move) Object.assign(x, { amount: t.amount, rate: t.rate });
    else {
      if (x.transactionType !== 'Comission' && old.value !== t.amount * t.rate) x.amount = (t.amount * t.rate) / x.rate;
      if (x.walletId === old.walletId) {
        x.walletId = t.walletId;
        if (t.caixinhaId) x.caixinhaId = t.caixinhaId;
        else delete x.caixinhaId;
      }
    }
  }
  return { updated: t, linkedLegs: group.length ? group : undefined };
}

/** Deletes a transaction with every leg booked with it. */
function deleteTransaction(data, id) {
  const s = txs(data);
  const t = byId(s.transactions, id, 'transaction', 'investment_transactions');
  const gone = s.transactions.filter((x) => x === t || (t.linkGroupId && x.linkGroupId === t.linkGroupId));
  s.transactions = s.transactions.filter((x) => !gone.includes(x));
  return { deleted: gone };
}

// ── Moving money between wallets or caixinhas ─────────────────────────────

const balance = (data, assetId, walletId, caixinhaId) =>
  (txs(data).transactions || [])
    .filter((t) => t.assetId === assetId && t.walletId === walletId && (caixinhaId === undefined || (t.caixinhaId || null) === caixinhaId))
    .reduce((a, t) => a + (iw.SIGN[t.transactionType] || 0) * t.amount, 0);

/**
 * Moves an asset between wallets, or cash between the caixinhas of one wallet: a
 * Rebalance-Out / Rebalance-In pair at cost, so nothing is bought, sold or earned.
 */
function transfer(data, { assetId, amount, fromWalletId, toWalletId = fromWalletId, fromCaixinhaId, toCaixinhaId, date }) {
  const a = findAsset(data, assetId);
  const from = findWallet(data, fromWalletId);
  const to = findWallet(data, toWalletId);
  const box = (w, id) => (id ? byId(w.caixinhas, id, 'caixinha', 'investment_reference') : undefined);
  const [fromBox, toBox] = [box(from, fromCaixinhaId), box(to, toCaixinhaId)];
  const inside = from === to;
  if (inside && fromBox === toBox) throw new InputError('pick a different destination');
  if ((fromBox || toBox) && !CURRENCY_SYMBOLS.has(a.symbol)) throw new InputError('only cash sits in a caixinha');
  const have = balance(data, assetId, from.id, inside || fromBox ? fromCaixinhaId || null : undefined);
  if (amount > have + 1e-9) throw new InputError(`only ${round(have, 8)} ${a.symbol} there`);
  const own = txs(data).transactions.filter((t) => t.assetId === assetId);
  let rate;
  if (inside) rate = a.symbol === 'USD' ? 1 : a.currentPrice ?? own.sort((x, y) => x.date.localeCompare(y.date)).at(-1)?.rate ?? 1;
  else {
    const bought = own.filter((t) => t.walletId === from.id && (t.transactionType === 'Buy' || t.transactionType === 'Rebalance-In'));
    const qty = bought.reduce((n, t) => n + t.amount, 0);
    rate = qty > 0 ? bought.reduce((n, t) => n + t.amount * t.rate, 0) / qty : a.currentPrice ?? 0;
  }
  const label = (b) => b?.name || 'Main balance';
  const common = {
    date,
    assetClass: a.assetClass,
    assetId,
    amount,
    rate,
    currency: inside && CURRENCIES.includes(a.symbol) ? a.symbol : 'USD',
    note: inside ? `Caixinha transfer ${label(fromBox)} -> ${label(toBox)}` : `Transfer ${from.name} -> ${to.name}`,
    linkGroupId: newId(),
  };
  const pair = [
    compact({ id: newId(), transactionType: 'Rebalance-Out', walletId: from.id, caixinhaId: fromCaixinhaId, ...common }),
    compact({ id: newId(), transactionType: 'Rebalance-In', walletId: to.id, caixinhaId: toCaixinhaId, ...common }),
  ];
  txs(data).transactions.push(...pair);
  return { moved: { asset: a.symbol, amount, from: [from.name, fromBox?.name].filter(Boolean).join(' / '), to: [to.name, toBox?.name].filter(Boolean).join(' / ') }, transactions: pair.map((t) => t.id) };
}

/** Corrects where an asset was: every one of its transactions in a wallet goes to another. */
function reassign(data, { assetId, fromWalletId, toWalletId }) {
  const a = findAsset(data, assetId);
  const [from, to] = [findWallet(data, fromWalletId), findWallet(data, toWalletId)];
  if (from === to) throw new InputError('pick a different destination');
  const own = txs(data).transactions.filter((t) => t.assetId === assetId && t.walletId === from.id);
  for (const t of own) {
    t.walletId = to.id;
    delete t.caixinhaId;
  }
  return { reassigned: a.symbol, from: from.name, to: to.name, transactions: own.length };
}

// ── Staking and income ────────────────────────────────────────────────────

function setStaking(data, { assetId, ...input }, today) {
  const a = findAsset(data, assetId);
  if (input.walletId) findWallet(data, input.walletId);
  const s = slice(data, 'investment-staking', { positions: [] });
  let p = s.positions.find((x) => x.assetId === assetId);
  if (!p) {
    need(input, ['stakedAmount'], 'staking position');
    s.positions.push((p = { id: newId(), assetId, unlockDays: 0 }));
  }
  patch(p, input, ['stakedAmount', 'unlockDays']);
  p.updatedAt = today;
  return { staking: { asset: a.symbol, ...p } };
}

const incomeState = (data) => slice(data, 'investment-income', { records: [] });

function saveIncome(data, { recordId, ...input }) {
  const s = incomeState(data);
  let r;
  if (recordId) r = byId(s.records, recordId, 'income record', 'investment_income');
  else {
    need(input, ['month', 'amountUSD'], 'income record');
    s.records.push((r = { id: newId() }));
  }
  return { [recordId ? 'updated' : 'added']: patch(r, input, ['month', 'amountUSD']) };
}

const MARKER = 'salary-receipt:';

/** A salary receipt from Finança as that month's income (SalaryReceiptListener): never counted twice. */
function salaryIncome(data, { id, date, amountUSD }) {
  const s = incomeState(data);
  const month = date.slice(0, 7);
  if (s.records.some((r) => r.note?.includes(MARKER + id))) return { added: false, reason: 'already recorded' };
  if (s.records.some((r) => r.month === month && !r.note?.includes(MARKER))) {
    return { added: false, reason: `Investments already has income for ${month} logged another way, so it was not added again (investment_save_income adds it anyway)` };
  }
  s.records.push({ id: newId(), month, amountUSD, note: `Salary from Finance (${MARKER}${id})` });
  return { added: true, month, amountUSD };
}

// ── Deletes ───────────────────────────────────────────────────────────────

const removeFrom = (key, list, what, hint) => (data, id) => {
  const s = slice(data, key, { [list]: [] });
  const x = byId(s[list], id, what, hint);
  s[list] = s[list].filter((y) => y !== x);
  return { deleted: x };
};
const DELETES = {
  transaction: deleteTransaction,
  income: removeFrom('investment-income', 'records', 'income record', 'investment_income'),
  staking: (data, id) => {
    const s = slice(data, 'investment-staking', { positions: [] });
    const p = s.positions.find((x) => x.id === id || x.assetId === id);
    if (!p) throw new InputError(`no staking position with id "${id}" (investment_reference lists them)`);
    s.positions = s.positions.filter((x) => x !== p);
    return { deleted: p, note: 'Rewards already booked stay.' };
  },
  wallet: (data, id) => {
    const w = findWallet(data, id);
    if (txs(data).transactions.some((t) => t.walletId === id)) throw new InputError(`"${w.name}" has transactions: hide it instead (investment_save_wallet)`);
    return removeFrom('investment-wallets', 'wallets', 'wallet')(data, id);
  },
  asset: (data, id) => {
    const a = findAsset(data, id);
    if (txs(data).transactions.some((t) => t.assetId === id || t.sourceAssetId === id)) throw new InputError(`"${a.symbol}" has transactions, so it stays`);
    const staking = st(data, 'investment-staking');
    if (staking.positions) staking.positions = staking.positions.filter((p) => p.assetId !== id);
    return removeFrom('investment-assets', 'assets', 'asset')(data, id);
  },
  caixinha: (data, id) => {
    const w = walletsState(data).wallets.find((x) => x.caixinhas?.some((c) => c.id === id));
    if (!w) throw new InputError(`no caixinha with id "${id}" (investment_reference lists them)`);
    const c = byId(w.caixinhas, id, 'caixinha');
    w.caixinhas = w.caixinhas.filter((x) => x !== c);
    const own = txs(data).transactions.filter((t) => t.caixinhaId === id);
    for (const t of own) delete t.caixinhaId;
    return { deleted: c, note: `Its money is back in ${w.name}'s main balance (${own.length} transactions).` };
  },
};
const remove = (data, { kind, id }) => DELETES[kind](data, id);

module.exports = { CURRENCIES, DELETE_KINDS: Object.keys(DELETES), saveWallet, saveCaixinha, addTrade, updateTransaction, transfer, reassign, setStaking, saveIncome, salaryIncome, remove };
