/**
 * One-off generator: downloads a PNG icon per crypto symbol into public/coins/.
 *
 *   node scripts/fetch-coin-icons.mjs
 *
 * Symbols and CoinGecko ids are read straight out of useCryptoPrices.ts so the
 * two can't drift — add a coin there and re-run this. Icons are committed, so
 * the app never hits CoinGecko for images at render time (one fewer network
 * dependency, and they still show when rate-limited or offline).
 *
 * Skips symbols whose file already exists, so re-runs are cheap and safe.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outDir = resolve(root, 'public/coins');
mkdirSync(outDir, { recursive: true });

// Pull the symbol -> coingecko-id pairs out of the hook's COINGECKO map.
const hookSrc = readFileSync(resolve(root, 'src/hooks/useCryptoPrices.ts'), 'utf8');
const mapBody = hookSrc.slice(
  hookSrc.indexOf('const COINGECKO'),
  hookSrc.indexOf('};', hookSrc.indexOf('const COINGECKO')),
);
const pairs = [...mapBody.matchAll(/^\s*([A-Z0-9()]+):\s*'([^']+)'/gm)].map((m) => [m[1], m[2]]);
if (pairs.length === 0) throw new Error('Could not parse COINGECKO map — did the hook change shape?');

// Stablecoins are priced at $1 without a CoinGecko id, so they are not in the
// map above; give them icons too by naming their ids explicitly.
const EXTRA = [['USDT', 'tether'], ['USDC', 'usd-coin'], ['DAI', 'dai']];

const wanted = [...pairs, ...EXTRA].filter(([sym]) => !existsSync(resolve(outDir, `${sym}.png`)));
console.log(`${pairs.length + EXTRA.length} symbols known, ${wanted.length} to download`);
if (wanted.length === 0) process.exit(0);

const byId = new Map(wanted.map(([sym, id]) => [id, sym]));

// /coins/markets returns the image url for many ids in one call (250 max).
const ids = [...byId.keys()].join(',');
const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&per_page=250`;
const res = await fetch(url);
if (!res.ok) throw new Error(`CoinGecko markets HTTP ${res.status}`);
const rows = await res.json();
console.log(`CoinGecko returned ${rows.length} of ${byId.size} requested ids`);

let saved = 0;
const missing = [];
for (const row of rows) {
  const symbol = byId.get(row.id);
  if (!symbol || !row.image) continue;
  // The list endpoint hands back the "large" variant; strip the size suffix
  // query so we store the plain file.
  const imgRes = await fetch(row.image.split('?')[0]);
  if (!imgRes.ok) { missing.push(symbol); continue; }
  const buf = Buffer.from(await imgRes.arrayBuffer());
  writeFileSync(resolve(outDir, `${symbol}.png`), buf);
  saved++;
  await new Promise((r) => setTimeout(r, 120)); // be polite to the free tier
}

// /coins/markets only lists coins it ranks; deprecated or very small listings
// are absent even though their id is valid. Ask for those one at a time.
const returnedIds = new Set(rows.map((r) => r.id));
const leftovers = [...byId.entries()].filter(([id]) => !returnedIds.has(id));
for (const [id, symbol] of leftovers) {
  await new Promise((r) => setTimeout(r, 1500)); // single-coin endpoint throttles hard
  const detail = await fetch(
    `https://api.coingecko.com/api/v3/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`
  );
  if (!detail.ok) { missing.push(symbol); continue; }
  const body = await detail.json();
  const img = body?.image?.large;
  if (!img) { missing.push(symbol); continue; }
  const imgRes = await fetch(img.split('?')[0]);
  if (!imgRes.ok) { missing.push(symbol); continue; }
  writeFileSync(resolve(outDir, `${symbol}.png`), Buffer.from(await imgRes.arrayBuffer()));
  saved++;
}

console.log(`saved ${saved} icon(s) to public/coins/`);
if (missing.length) console.log(`no icon for: ${[...new Set(missing)].join(', ')}`);
