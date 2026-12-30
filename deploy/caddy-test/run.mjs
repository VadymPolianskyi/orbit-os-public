// Runs the real Caddyfile in the real Caddy image, with stand-ins for every upstream, and checks
// the promises the rest of the suite relies on: nothing opens without a login, and nobody can
// say who they are except tinyauth. Needs Docker and free ports 80/443: CI runs it.
//
//   node deploy/caddy-test/run.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const IMAGE = 'caddy:2-alpine';
const NAME = 'orbit-caddy-test';
const MARKET_PORT = 9999;
const UPSTREAMS = { 'sync-server': 8749, 'saude-api': 8748, 'events-api': 8745, 'fitness-sync': 8747, 'mcp-server': 8751, 'ai-server': 8752, 'drive-backup': 8753, 'backup-server': 8750 };
const APPS = ['', 'finance.', 'investments.', 'fitness.', 'goals.', 'saude.', 'events.'];

const servers = [];
const listen = (port, handler) => new Promise((resolve) => servers.push(createServer(handler).listen(port, '0.0.0.0', resolve)));

// tinyauth: the cookie "session=ok" is Vadym. It sends no Remote-Email on purpose: the case
// where a forged one used to slip through.
await listen(3000, (req, res) => {
  if (req.url.startsWith('/api/auth/caddy')) {
    if (/session=ok/.test(req.headers.cookie || '')) return res.writeHead(200, { 'Remote-User': 'vadym' }).end();
    return res.writeHead(302, { Location: 'https://auth.localhost/login' }).end();
  }
  res.end('tinyauth');
});
// Every app server answers with what it was sent.
for (const [name, port] of Object.entries(UPSTREAMS)) {
  await listen(port, (req, res) => res.setHeader('content-type', 'application/json').end(JSON.stringify({ name, url: req.url, headers: req.headers })));
}
await listen(MARKET_PORT, (req, res) => res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'a=b', 'content-security-policy': "script-src 'unsafe-inline'" }).end(JSON.stringify({ name: 'market', url: req.url, headers: req.headers })));

const dir = mkdtempSync(join(tmpdir(), 'orbit-caddy-'));
const original = readFileSync(new URL('../Caddyfile', import.meta.url), 'utf8');
// The market sites are the only upstreams not on our network.
const caddyfile = original.replace('reverse_proxy https://{args[1]} {', `reverse_proxy http://127.0.0.1:${MARKET_PORT} {`);
if (caddyfile === original) throw new Error('the (market) snippet changed: update this test');
writeFileSync(join(dir, 'Caddyfile'), caddyfile);
for (const site of ['hub', 'finance', 'investments', 'fitness', 'goals', 'saude', 'events', 'auth']) {
  mkdirSync(join(dir, 'srv', site), { recursive: true });
  writeFileSync(join(dir, 'srv', site, 'index.html'), `site:${site}`);
}

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
// Not --rm: if it stops by itself, its log below says why.
docker('run', '-d', '--name', NAME, '--network', 'host', '-e', 'DOMAIN=localhost', '-e', 'ACME_EMAIL=test@example.com',
  ...['tinyauth', ...Object.keys(UPSTREAMS)].flatMap((h) => ['--add-host', `${h}:127.0.0.1`]),
  '-v', `${join(dir, 'Caddyfile')}:/etc/caddy/Caddyfile:ro`, '-v', `${join(dir, 'srv')}:/srv:ro`, IMAGE);

function get(sub, path, headers = {}, method = 'GET') {
  const host = `${sub}localhost`;
  return new Promise((resolve, reject) => {
    const req = https.request({ host: '127.0.0.1', port: 443, servername: host, path, method, headers: { Host: host, ...headers }, rejectUnauthorized: false, timeout: 5000 }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c)).on('end', () => {
        let json = null;
        try {
          json = JSON.parse(body);
        } catch {
          // a page
        }
        resolve({ status: res.statusCode, headers: res.headers, body, json });
      });
    });
    req.on('error', reject).on('timeout', () => req.destroy(new Error('timeout'))).end();
  });
}

let failed = 0;
let finished = false;
function check(what, ok, got) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `  got: ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
}
const session = { Cookie: 'session=ok' };
const forged = { 'Remote-User': 'joyce', 'Remote-Email': 'joyce@example.com', 'Remote-Name': 'Joyce', 'Remote-Groups': 'admin' };
const identity = (r) => Object.fromEntries(Object.entries(r.json?.headers || {}).filter(([k]) => k.startsWith('remote-')));

try {
  for (let i = 0; ; i++) {
    try {
      await get('auth.', '/login');
      break;
    } catch (err) {
      if (i > 40) throw err;
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  for (const sub of APPS) {
    for (const path of ['/', '/__sync/me', '/api/state']) {
      const r = await get(sub, path, forged);
      check(`${sub || 'hub'} ${path} without a login goes to the login page`, r.status === 302 && r.headers.location?.startsWith('https://auth.'), r.status);
    }
    const page = await get(sub, '/', session);
    const csp = page.headers['content-security-policy'] || '';
    check(`${sub || 'hub'} page has its Content-Security-Policy`, page.status === 200 && page.body.startsWith('site:') && /script-src 'self' 'sha256-/.test(csp) && /connect-src 'self'[^{]*; frame-src 'self' blob: https:\/\/\*\.localhost;/.test(csp) && !/\{|unsafe-eval/.test(csp), csp);
    check(`${sub || 'hub'} may be framed only by the hub`, csp.includes(sub ? "frame-ancestors 'self' https://localhost" : "frame-ancestors 'none'"), csp);
  }

  const me = await get('finance.', '/__sync/me', { ...session, ...forged });
  check('forged identity headers never replace or add to the login', JSON.stringify(identity(me)) === '{"remote-user":"vadym"}', identity(me));

  const hook = await get('fitness.', '/api/workouts/webhook', forged, 'POST');
  check('the workout webhook is reachable without a login, and carries no identity', hook.json?.name === 'fitness-sync' && Object.keys(identity(hook)).length === 0, identity(hook));
  for (const path of ['/api/workouts/pending', '/api/workouts/webhook/../pending', '/api/workouts/webhook/']) {
    const r = await get('fitness.', path, forged);
    check(`fitness ${path} needs a login`, r.status === 302, r.status);
  }

  const mcp = await get('mcp.', '/mcp', forged, 'POST');
  check('mcp: public paths carry no identity', mcp.json?.name === 'mcp-server' && Object.keys(identity(mcp)).length === 0, identity(mcp));
  for (const path of ['/authorize', '/oauth/consent']) check(`mcp ${path} needs a login`, (await get('mcp.', path, forged)).status === 302);
  for (const path of ['/authorize/', '//authorize', '/x/../authorize', '/%61uthorize']) {
    const r = await get('mcp.', path, forged);
    check(`mcp ${path}: a login or no identity`, r.status === 302 || Object.keys(identity(r)).length === 0, identity(r));
  }

  const internal = await get('finance.', '/internal/complete', session, 'POST');
  check("ai-server's internal API is not routed", internal.json === null, internal.json);

  const drive = await get('', '/__drive/status', { ...session, ...forged });
  check('the hub reaches the Drive backup as the signed-in person', drive.json?.name === 'drive-backup' && JSON.stringify(identity(drive)) === '{"remote-user":"vadym"}', drive.json);
  check('the Drive backup needs a login', (await get('', '/__drive/status', forged)).status === 302);
  for (const sub of APPS.slice(1)) check(`${sub} does not route the Drive backup`, (await get(sub, '/__drive/status', session)).json === null);

  const market = await get('investments.', '/bingnews/news/search?q=x', session);
  check('market data reaches the app without anything of ours', market.json?.url === '/news/search?q=x' && !market.json.headers.cookie && Object.keys(identity(market)).length === 0, market.json);
  check("somebody else's page can't run scripts on our address", /sandbox/.test(market.headers['content-security-policy']) && !/unsafe-inline/.test(market.headers['content-security-policy']) && !market.headers['set-cookie'], market.headers);

  const login = await get('auth.', '/login');
  check('the login page is framed only by the hub', login.body === 'site:auth' && /script-src 'self';.*frame-ancestors 'self' https:\/\/localhost$/.test(login.headers['content-security-policy']), login.headers);
  finished = true;
} finally {
  if (failed || !finished) execFileSync('docker', ['logs', '--tail', '40', NAME], { stdio: 'inherit' });
  docker('rm', '-f', NAME);
  servers.forEach((s) => s.close());
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
