// In-memory stand-ins for sync-server, Saúde and Event Scout, and an OAuth client that
// goes through the whole sign-in the way ChatGPT does.
const crypto = require('crypto');
const request = require('supertest');

/** Backends over in-memory documents, with sync-server's rev rule and per-person reads. */
function fakeBackends(docs = {}, { staleTimes = 0 } = {}) {
  const store = new Map(Object.entries(docs).map(([k, data]) => [k, { rev: 1, data }]));
  let stale = staleTimes;
  const files = new Map();
  const calls = { puts: 0, saude: [], events: [] };
  return {
    calls,
    docs: store,
    async readDoc(person, app, scope) {
      if (app === 'goals' && scope !== person) throw Object.assign(new Error(`this goals data belongs to ${scope}`), { status: 403 });
      const d = store.get(`${app}/${scope}`);
      return d ? structuredClone(d) : { rev: 0, data: {} };
    },
    async updateDoc(person, app, scope, change) {
      if (app !== 'finance' && app !== 'investment' && scope !== person) throw Object.assign(new Error('not yours'), { status: 403 });
      for (;;) {
        const cur = store.get(`${app}/${scope}`) || { rev: 0, data: {} };
        const data = structuredClone(cur.data);
        const result = change(data);
        calls.puts++;
        if (stale > 0) {
          stale--;
          continue; // as if someone else saved in between
        }
        store.set(`${app}/${scope}`, { rev: cur.rev + 1, data });
        return { ...result, rev: cur.rev + 1 };
      }
    },
    files,
    addFile: async (person, app, body) => {
      if (!body.toString('latin1').startsWith('\x89PNG')) throw Object.assign(new Error('only JPEG, PNG, WebP, GIF and PDF files'), { status: 415 });
      const id = `f${files.size + 1}`;
      files.set(id, body);
      return { id, mime: 'image/png', size: body.length };
    },
    readFile: async (person, app, id) => ({ body: files.get(id), mime: 'image/png' }),
    deleteFile: async (person, app, id) => files.delete(id),
    fetchFile: async (url) => Buffer.from(`\x89PNG ${url}`, 'latin1'),
    saude: async (method, path, body) => {
      calls.saude.push({ method, path, body });
      return method === 'POST' && path === '/api/medicines' ? { medicine: { id: 'm9', name: body.name } } : { ok: true };
    },
    eventsApi: async (method, path, body) => {
      calls.events.push({ method, path, body });
      if (path === '/api/profile' || path.startsWith('/api/profile/')) return { learned: { likes: 'jazz', dislikes: 'rodeo', ...(method === 'PUT' ? body : {}) }, tagWeights: [{ tag: 'jazz', weight: 1 }] };
      if (path.startsWith('/api/cities')) return [{ id: 1, nome: 'Cidade', uf: 'SC' }];
      if (path === '/api/manual-events') return { id: 'manual-1', ...body };
      return [{ id: 'e1', title: 'Jazz', status: body?.status }, { id: 's1', title: 'Show', status: body?.status || 'going' }];
    },
    market: {
      currencyRates: async () => ({ UAH: 0.125, USD: 5 }),
      rates: async (a) => ({ rates: { selicTarget: { latest: { date: '2026-12-18', value: 14.25 } } }, args: a }),
      quote: async ({ symbols }) => ({ quotes: symbols.map((s) => ({ symbol: s, price: 1 })) }),
    },
    saudeState: async () => ({ rev: 3, data: { medicines: [{ id: 'm1', name: 'Dipirona' }], settings: { secret: 1 } } }),
    events: async () => ({ events: [{ id: 'e1', title: 'Jazz', url: 'https://example.com/jazz', startDate: '2026-12-20', image: 'x' }], lastResearch: '2026-12-01' }),
    myEvents: async () => [
      { id: 's1', title: 'Show', status: 'going' },
      { id: 's2', title: 'Nope', status: 'dismissed' },
    ],
  };
}

const b64url = (buf) => buf.toString('base64url');

/** Registers a client, signs in as `as` (Remote-User from loopback), consents, gets tokens. */
async function connect(app, { as = 'vadym', write = true, approve = true, scope = 'read write' } = {}) {
  const reg = await request(app)
    .post('/register')
    .send({ client_name: 'ChatGPT', redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'], token_endpoint_auth_method: 'none' });
  if (reg.status !== 201) throw new Error(`register ${reg.status} ${JSON.stringify(reg.body)}`);
  const client = reg.body;
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const auth = await request(app)
    .get('/authorize')
    .set('Remote-User', as)
    .query({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: client.redirect_uris[0],
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st4te',
      scope,
    });
  if (auth.status !== 200) throw new Error(`authorize ${auth.status} ${auth.text}`);
  const pending = /name="pending" value="([^"]+)"/.exec(auth.text)[1];
  const form = { pending, decision: approve ? 'allow' : 'deny' };
  if (write) form.write = 'on';
  const consent = await request(app).post('/oauth/consent').set('Remote-User', as).type('form').send(form);
  const redirect = new URL(consent.headers.location);
  if (!approve) return { client, redirect };
  const token = await request(app).post('/token').type('form').send({
    grant_type: 'authorization_code',
    code: redirect.searchParams.get('code'),
    code_verifier: verifier,
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
  });
  return { client, redirect, verifier, consentPage: auth.text, token: token.body, tokenStatus: token.status };
}

let rpcId = 0;
/** One JSON-RPC call to /mcp; returns the parsed `result` (or the whole body on error). */
async function rpc(app, accessToken, method, params = {}) {
  const res = await request(app)
    .post('/mcp')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('Accept', 'application/json, text/event-stream')
    .send({ jsonrpc: '2.0', id: ++rpcId, method, params });
  return { status: res.status, body: res.body, result: res.body?.result };
}

async function callTool(app, accessToken, name, args = {}) {
  const { result, body, status } = await rpc(app, accessToken, 'tools/call', { name, arguments: args });
  if (!result) throw new Error(`tools/call ${name}: ${status} ${JSON.stringify(body)}`);
  return { ...result, json: result.isError ? null : JSON.parse(result.content[0].text) };
}

module.exports = { fakeBackends, connect, rpc, callTool };
