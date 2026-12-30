const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { createApp } = require('../server');
const { createOAuthStore } = require('../oauthStore');
const { parsePeople } = require('../people');
const { fakeBackends, connect, rpc, callTool } = require('./helpers');

const people = parsePeople('vadym|Vadym Polianskyi|vadym,vadym@example.com|en;joyce|Joyce Example|joyce|pt');

const financeDoc = () => ({
  'finance-categories': {
    version: 3,
    state: {
      categories: [{ id: 'food', name: 'Alimentação' }, { id: 'car', name: 'Carro' }],
      subcategories: [{ id: 'mkt', categoryId: 'food', name: 'Mercado' }],
    },
  },
  'finance-credit-cards': { version: 1, state: { cards: [{ id: 'nu', name: 'Nubank' }] } },
  'finance-entries': {
    version: 2,
    state: {
      monthConfigs: [{ year: 2026, month: 11, plannedSalary: 1000000, actualSalary: 1000000 }],
      entries: [
        { id: 'a', year: 2026, month: 11, categoryId: 'food', name: 'Mercado', plannedAmount: 50000, actualAmount: 45000, isPaid: true },
        { id: 'b', year: 2026, month: 11, categoryId: 'food', name: 'iFood', plannedAmount: 3000, isPaid: true, creditCardId: 'nu' },
        { id: 'c', year: 2026, month: 11, categoryId: 'car', name: 'Fatura Nubank', plannedAmount: 3000, isPaid: true, paysCardId: 'nu' },
        { id: 'd', year: 2026, month: 12, categoryId: 'car', name: 'IPVA', plannedAmount: 80000, isPaid: false },
      ],
    },
  },
});

function setup({ backends = fakeBackends({ 'finance/shared': financeDoc() }), devUser = null } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
  const app = createApp({ publicUrl: 'http://localhost:8751', dataDir, people, devUser, backends });
  return { app, backends, dataDir };
}

describe('OAuth', () => {
  test('publishes the metadata ChatGPT discovers the server with', async () => {
    const { app } = setup();
    const as = await request(app).get('/.well-known/oauth-authorization-server');
    expect(as.body.registration_endpoint).toBe('http://localhost:8751/register');
    expect(as.body.code_challenge_methods_supported).toEqual(['S256']);
    const pr = await request(app).get('/.well-known/oauth-protected-resource/mcp');
    expect(pr.body.resource).toBe('http://localhost:8751/mcp');
    const mcp = await request(app).post('/mcp').send({});
    expect(mcp.status).toBe(401);
    expect(mcp.headers['www-authenticate']).toContain('resource_metadata="http://localhost:8751/.well-known/oauth-protected-resource/mcp"');
  });

  test('a full sign-in gives tokens for the person who signed in', async () => {
    const { app } = setup();
    const c = await connect(app, { as: 'vadym@example.com' });
    expect(c.consentPage).toContain('Vadym Polianskyi');
    expect(c.redirect.searchParams.get('state')).toBe('st4te');
    expect(c.tokenStatus).toBe(200);
    expect(c.token.scope).toBe('read write');
    const who = await callTool(app, c.token.access_token, 'whoami');
    expect(who.json.me).toEqual({ id: 'vadym', name: 'Vadym Polianskyi' });
    expect(who.json.canMakeChanges).toBe(true);
  });

  test('the consent page speaks the person\'s language', async () => {
    const { app } = setup();
    const c = await connect(app, { as: 'joyce' });
    expect(c.consentPage).toContain('Conectar ao Orbit');
  });

  test('nobody signed in (no trusted Remote-User) gets no consent page', async () => {
    const { app } = setup();
    const reg = await request(app).post('/register').send({ redirect_uris: ['https://chatgpt.com/cb'], token_endpoint_auth_method: 'none' });
    const res = await request(app).get('/authorize').query({
      response_type: 'code',
      client_id: reg.body.client_id,
      redirect_uri: 'https://chatgpt.com/cb',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
    });
    expect(res.status).toBe(403);
  });

  test('a consent can only be answered by the person it was shown to', async () => {
    const { app } = setup();
    const reg = await request(app).post('/register').send({ redirect_uris: ['https://chatgpt.com/cb'], token_endpoint_auth_method: 'none' });
    const page = await request(app).get('/authorize').set('Remote-User', 'vadym').query({
      response_type: 'code',
      client_id: reg.body.client_id,
      redirect_uri: 'https://chatgpt.com/cb',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
    });
    const pending = /name="pending" value="([^"]+)"/.exec(page.text)[1];
    const res = await request(app).post('/oauth/consent').set('Remote-User', 'joyce').type('form').send({ pending, decision: 'allow' });
    expect(res.status).toBe(400);
  });

  test('Cancel sends access_denied back and issues nothing', async () => {
    const { app } = setup();
    const c = await connect(app, { approve: false });
    expect(c.redirect.searchParams.get('error')).toBe('access_denied');
    expect(c.redirect.searchParams.get('code')).toBeNull();
  });

  test('a code works once, and only with its PKCE verifier', async () => {
    const { app } = setup();
    const c = await connect(app);
    const again = await request(app).post('/token').type('form').send({
      grant_type: 'authorization_code',
      code: c.redirect.searchParams.get('code'),
      code_verifier: c.verifier,
      client_id: c.client.client_id,
    });
    expect(again.status).toBe(400);
  });

  test('refresh tokens rotate: the old one stops working', async () => {
    const { app } = setup();
    const c = await connect(app);
    const r1 = await request(app).post('/token').type('form').send({ grant_type: 'refresh_token', refresh_token: c.token.refresh_token, client_id: c.client.client_id });
    expect(r1.status).toBe(200);
    expect(r1.body.scope).toBe('read write');
    const r2 = await request(app).post('/token').type('form').send({ grant_type: 'refresh_token', refresh_token: c.token.refresh_token, client_id: c.client.client_id });
    expect(r2.status).toBe(400);
    expect((await callTool(app, r1.body.access_token, 'whoami')).json.me.id).toBe('vadym');
  });

  test('tokens are stored only as hashes', async () => {
    const { app, dataDir } = setup();
    const c = await connect(app);
    const file = fs.readFileSync(path.join(dataDir, 'oauth.json'), 'utf8');
    expect(file).not.toContain(c.token.access_token);
    expect(file).not.toContain(c.token.refresh_token);
  });

  test('a forged Remote-User from an untrusted address is ignored', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    const app = createApp({ publicUrl: 'http://localhost:8751', dataDir, people, trustedProxies: ['10.9.9.9'], backends: fakeBackends() });
    const reg = await request(app).post('/register').send({ redirect_uris: ['https://chatgpt.com/cb'], token_endpoint_auth_method: 'none' });
    const res = await request(app).get('/authorize').set('Remote-User', 'vadym').query({
      response_type: 'code',
      client_id: reg.body.client_id,
      redirect_uri: 'https://chatgpt.com/cb',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
    });
    expect(res.status).toBe(403);
  });
});

describe('who may connect', () => {
  const EVIL = 'https://evil.example/cb';

  test('a client that would send the code to an unknown site cannot register', async () => {
    const { app } = setup();
    for (const redirect_uris of [[EVIL], ['https://chatgpt.com/cb', EVIL], ['https://chatgpt.com.evil.example/cb'], ['https://x.chatgpt.com/cb'], ['http://chatgpt.com/cb'], ['https://chatgpt.com@evil.example/cb']]) {
      const res = await request(app).post('/register').send({ client_name: 'ChatGPT', redirect_uris, token_endpoint_auth_method: 'none' });
      expect(res.status, redirect_uris.join()).toBe(400);
      expect(res.body.error).toBe('invalid_client_metadata');
    }
    for (const uri of ['https://chatgpt.com/cb', 'https://claude.ai/api/mcp/auth_callback', 'http://localhost:3334/cb', 'http://127.0.0.1:9/cb']) {
      const res = await request(app).post('/register').send({ redirect_uris: [uri], token_endpoint_auth_method: 'none' });
      expect(res.status, uri).toBe(201);
    }
  });

  test('one registered before the rule existed gets no consent page', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    fs.writeFileSync(path.join(dataDir, 'oauth.json'), JSON.stringify({ clients: { old: { client_id: 'old', client_name: 'ChatGPT', redirect_uris: [EVIL], token_endpoint_auth_method: 'none' } } }));
    const app = createApp({ publicUrl: 'http://localhost:8751', dataDir, people, backends: fakeBackends() });
    const res = await request(app).get('/authorize').set('Remote-User', 'vadym').query({ response_type: 'code', client_id: 'old', redirect_uri: EVIL, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' });
    expect(res.status).toBe(400);
    expect(res.text).not.toContain('name="pending"');
  });

  test('the consent page says where access goes, and can run no script', async () => {
    const { app } = setup();
    const c = await connect(app);
    expect(c.consentPage).toContain('<b>chatgpt.com</b>');
    const page = await request(app).get('/authorize').set('Remote-User', 'vadym').query({ response_type: 'code', client_id: c.client.client_id, redirect_uri: c.client.redirect_uris[0], code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' });
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
  });

  test('registrations are capped; clients in use and new ones are never dropped', () => {
    let time = Date.parse('2026-12-01T00:00:00Z');
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    const store = createOAuthStore(dataDir, { now: () => time, maxClients: 3 });
    const add = (id) => store.saveClient({ client_id: id, client_id_issued_at: Math.floor(time / 1000) });
    ['used', 'idle', 'idle2'].forEach(add);
    store.putRefresh('token', { clientId: 'used' }, 60 * 86_400_000);
    expect(add('flood')).toBeNull(); // everything here is from today
    time += 2 * 86_400_000;
    expect(add('new')).toBeTruthy();
    expect(['used', 'idle', 'idle2', 'new'].map((id) => Boolean(store.getClient(id)))).toEqual([true, false, true, true]);
    expect(store.getClient('constructor')).toBeUndefined();
  });
});

describe('development sign-in', () => {
  test('a website in the same browser is not the dev user', async () => {
    const { app } = setup({ devUser: 'vadym' });
    const reg = await request(app).post('/register').send({ redirect_uris: ['https://chatgpt.com/cb'], token_endpoint_auth_method: 'none' });
    const open = (headers) => request(app).get('/authorize').set(headers).query({ response_type: 'code', client_id: reg.body.client_id, redirect_uri: 'https://chatgpt.com/cb', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' });
    expect((await open({})).status).toBe(200);
    expect((await open({ Host: 'rebind.evil.example' })).status).toBe(403);
    expect((await open({ Origin: 'https://evil.example' })).status).toBe(403);
  });
});

describe('scopes', () => {
  test('the consent checkbox decides write, even when the client asked only for read (ChatGPT does)', async () => {
    const { app } = setup();
    const c = await connect(app, { scope: 'read' });
    expect(c.token.scope).toBe('read write');
    const { json } = await callTool(app, c.token.access_token, 'whoami');
    expect(json.canMakeChanges).toBe(true);
    const ro = await connect(app, { scope: 'read write', write: false });
    expect(ro.token.scope).toBe('read');
  });

  test('a refresh that names only "read" keeps the write access the person granted', async () => {
    const { app } = setup();
    const c = await connect(app, { scope: 'read' });
    const r = await request(app).post('/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: c.token.refresh_token,
      client_id: c.client.client_id,
      scope: 'read',
    });
    expect(r.status).toBe(200);
    expect(r.body.scope).toBe('read write');
  });
});

describe('tools', () => {
  test('read-only consent: no write tools, and reads still work', async () => {
    const { app } = setup();
    const c = await connect(app, { write: false });
    expect(c.token.scope).toBe('read');
    const { result } = await rpc(app, c.token.access_token, 'tools/list');
    const names = result.tools.map((t) => t.name);
    expect(names).toContain('finance_months');
    expect(names).toEqual(expect.arrayContaining(['finance_debts', 'finance_budget', 'finance_plans']));
    expect(names).not.toContain('finance_add_spending');
    expect(result.tools.find((t) => t.name === 'finance_months').annotations.readOnlyHint).toBe(true);
  });

  test('finance_months counts a card charge once, through its bill', async () => {
    const { app } = setup();
    const c = await connect(app);
    const { json } = await callTool(app, c.token.access_token, 'finance_months', { from: '2026-11', to: '2026-11' });
    expect(json.months).toEqual([
      expect.objectContaining({ month: '2026-11', receivedSalaryBRL: 10000, spentBRL: 480, spentByCategoryBRL: { Alimentação: 450, Carro: 30 } }),
    ]);
  });

  test('finance_add_spending adds a paid quick spending by the signed-in person', async () => {
    const { app, backends } = setup();
    const c = await connect(app, { as: 'joyce' });
    const res = await callTool(app, c.token.access_token, 'finance_add_spending', {
      name: 'Padaria',
      amountBRL: 12.34,
      categoryId: 'food',
      subcategoryId: 'mkt',
      date: '2026-12-18',
    });
    expect(res.json.added).toMatchObject({ month: '2026-12', category: 'Alimentação', actualBRL: 12.34, kind: 'quick-spending', addedBy: 'joyce' });
    const saved = backends.docs.get('finance/shared').data['finance-entries'].state.entries.at(-1);
    expect(saved).toMatchObject({ year: 2026, month: 12, plannedAmount: 1234, actualAmount: 1234, isPaid: true, isQuickExpense: true, paidDate: '2026-12-18', addedBy: 'joyce' });
    expect(backends.docs.get('finance/shared').data['finance-entries'].version).toBe(2);
  });

  test('a fill-up is logged in Garagem and the budget, then read back with finance_fuel', async () => {
    const doc = financeDoc();
    doc['finance-vehicles'] = { version: 1, state: { vehicles: [{ id: 'v', name: 'HR-V', purchaseDate: '2024-06-01', purchaseOdometer: 30000, budgetCategoryId: 'car' }], expenses: [] } };
    const { app, backends } = setup({ backends: fakeBackends({ 'finance/shared': doc }) });
    const c = await connect(app);
    const token = c.token.access_token;
    const res = await callTool(app, token, 'finance_log_fuel', { odometerKm: 69600, fuel: 'aditivada', fullTank: true, liters: 40, totalBRL: 260, date: '2026-12-22', forPerson: 'joyce' });
    expect(res.json.logged).toMatchObject({ odometerKm: 69600, pricePerLiterBRL: 6.5 });
    expect(backends.docs.get('finance/shared').data['finance-entries'].state.entries.at(-1)).toMatchObject({ categoryId: 'car', actualAmount: 26000, addedBy: 'joyce' });
    const read = await callTool(app, token, 'finance_fuel');
    expect(read.json.vehicles[0]).toMatchObject({ name: 'HR-V', currentKm: 69600, totalFillUps: 1 });
    const incomplete = await callTool(app, token, 'finance_log_fuel', { odometerKm: 69700, fuel: 'comum', liters: 40, totalBRL: 260 });
    expect(incomplete.isError).toBe(true); // fullTank must be asked for, not assumed
  });

  test('a wrong category is refused with a useful message, nothing saved', async () => {
    const { app, backends } = setup();
    const c = await connect(app);
    const res = await callTool(app, c.token.access_token, 'finance_add_spending', { name: 'X', amountBRL: 1, categoryId: 'food', subcategoryId: 'nope' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('not in Alimentação');
    expect(backends.calls.puts).toBe(0);
  });

  test('a write that meets a newer document is re-applied on it, not lost', async () => {
    const backends = fakeBackends({ 'finance/shared': financeDoc() }, { staleTimes: 2 });
    const { app } = setup({ backends });
    const c = await connect(app);
    await callTool(app, c.token.access_token, 'finance_add_spending', { name: 'Café', amountBRL: 5, categoryId: 'food' });
    expect(backends.calls.puts).toBe(3);
    expect(backends.docs.get('finance/shared').data['finance-entries'].state.entries).toHaveLength(5);
  });

  test('goals of another person stay off limits', async () => {
    const backends = fakeBackends({ 'goals/joyce': { 'goals-habits': { version: 1, state: { habits: [], logs: {} } } } });
    const { app } = setup({ backends });
    const c = await connect(app, { as: 'vadym' });
    // The tool only ever asks for the signed-in person's own goals.
    const res = await callTool(app, c.token.access_token, 'goals_habits');
    expect(res.json.habits).toEqual([]);
  });

  test('fitness writes go to the signed-in person\'s own document', async () => {
    const backends = fakeBackends({});
    const { app } = setup({ backends });
    const c = await connect(app, { as: 'joyce' });
    await callTool(app, c.token.access_token, 'fitness_log_food', { name: 'Açaí', meal: 'snack', calories: 300, date: '2026-12-18' });
    expect(backends.docs.get('fitness/joyce').data['fitness-food'].state.entries[0]).toMatchObject({ name: 'Açaí', calories: 300 });
    expect(backends.docs.has('fitness/vadym')).toBe(false);
  });

  test('a food fix over MCP: check finds it, update corrects it, an unknown id is a clear error', async () => {
    const backends = fakeBackends({});
    const { app } = setup({ backends });
    const c = await connect(app, { as: 'joyce' });
    const t = c.token.access_token;
    const { json: added } = await callTool(app, t, 'fitness_log_food', { name: 'Frango', meal: 'lunch', calories: 1650, protein: 31, fat: 3.6, grams: 100, date: '2026-12-18' });
    const { json: check } = await callTool(app, t, 'fitness_check_food', { from: '2026-12-01' });
    expect(check.issues.map((i) => i.id)).toEqual([added.added.id]);
    await callTool(app, t, 'fitness_update_food', { id: added.added.id, calories: 165 });
    expect(backends.docs.get('fitness/joyce').data['fitness-food'].state.entries[0].calories).toBe(165);
    const bad = await callTool(app, t, 'fitness_delete_food', { id: 'nope' });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('no food entry');
    const { result } = await rpc(app, t, 'tools/list');
    expect(result.tools.find((x) => x.name === 'fitness_delete_food').annotations.destructiveHint).toBe(true);
  });

  test('goals: a plan created over MCP shows in the outline; a refused change saves nothing', async () => {
    const backends = fakeBackends({});
    const { app } = setup({ backends });
    const c = await connect(app);
    const t = c.token.access_token;
    const { json: path } = await callTool(app, t, 'goals_create_path', { name: 'Career' });
    const { json: plan } = await callTool(app, t, 'goals_create_plan', {
      title: 'Learn Rust', pathId: path.created.id,
      subGoals: [{ key: 'b', title: 'Book', tasks: [{ title: 'Ch. 1', status: 'completed' }, { title: 'Ch. 2' }] }, { title: 'Project', dependsOn: ['b'] }],
    });
    expect(plan.created).toMatchObject({ subGoals: 2, tasks: 2 });
    const { json: out } = await callTool(app, t, 'goals_outline');
    expect(out.paths[0].goals[0]).toMatchObject({ title: 'Learn Rust', status: 'in-progress', progressPct: 50 });
    const puts = backends.calls.puts;
    const bad = await callTool(app, t, 'goals_update_goal', { id: plan.created.goalId, dependsOn: [plan.created.goalId] });
    expect(bad.isError).toBe(true);
    expect(backends.calls.puts).toBe(puts);
  });

  test('hobbies: a list saved in one call; a refused one saves nothing; read-only sees no write tool', async () => {
    const backends = fakeBackends({ 'goals/vadym': { 'goals-habits': { version: 1, state: { habits: [{ id: 'h1', name: 'Read' }], logs: {} } } } });
    const { app } = setup({ backends });
    const t = (await connect(app)).token.access_token;
    const { json } = await callTool(app, t, 'goals_save_hobbies', { hobbies: [{ name: 'Chess', status: 'active' }, { name: 'Dance', status: 'try', together: 'yes', health: { cardio: 2 } }] });
    expect(json.saved.map((x) => x.hobby.name)).toEqual(['Chess', 'Dance']);
    expect(backends.docs.get('goals/vadym').data['goals-habits'].state.habits).toEqual([{ id: 'h1', name: 'Read' }]);
    const puts = backends.calls.puts;
    for (const hobbies of [[{ name: 'Golf', status: 'try' }, { name: 'chess', status: 'try' }], [{ name: 'Golf', status: 'someday' }], [{ name: 'Golf', status: 'try', health: { strength: 9 } }], [{ name: 'Golf', status: 'try', costs: [{ financeBillId: 'nope' }] }]]) {
      expect((await callTool(app, t, 'goals_save_hobbies', { hobbies })).isError).toBe(true);
    }
    expect(backends.calls.puts).toBe(puts);
    await callTool(app, t, 'goals_log_hobby', { hobbyId: json.saved[0].hobby.id });
    const { json: view } = await callTool(app, t, 'goals_hobbies');
    expect(view.hobbies.map((h) => [h.name, h.timesDone])).toEqual([['Chess', 1], ['Dance', 0]]);

    const ro = (await connect(app, { write: false })).token.access_token;
    const names = (await rpc(app, ro, 'tools/list')).result.tools.map((x) => x.name);
    expect(names).toContain('goals_hobbies');
    expect(names.filter((n) => /hobb/.test(n))).toEqual(['goals_hobbies']);
  });

  test('saude writes go through Saúde\'s own API and never queue its AI', async () => {
    const backends = fakeBackends({});
    const { app } = setup({ backends });
    const c = await connect(app);
    const t = c.token.access_token;
    await callTool(app, t, 'saude_add_medicine', { name: 'Ibuprofeno', package: { expiresOn: '2027-08', quantity: 20 }, note: 'Gaveta' });
    await callTool(app, t, 'saude_log_dose', { personId: 'p1', medicineId: 'm9', units: 1 });
    await callTool(app, t, 'saude_update_document', { id: 'doc 1', followUpOn: '2027-03-01', note: null });
    expect(backends.calls.saude).toEqual([
      { method: 'POST', path: '/api/medicines', body: { name: 'Ibuprofeno', package: { expiresOn: '2027-08', quantity: 20 }, classify: false } },
      { method: 'PATCH', path: '/api/medicines/m9', body: { note: 'Gaveta' } },
      { method: 'POST', path: '/api/doses', body: { personId: 'p1', medicineId: 'm9', units: 1 } },
      { method: 'PATCH', path: '/api/documents/doc%201', body: { followUpOn: '2027-03-01', note: null } },
    ]);
  });

  test('investment asset descriptions are written to the shared document; market data and tax rules are readable', async () => {
    const backends = fakeBackends({ 'investment/shared': { 'investment-assets': { version: 1, state: { assets: [{ id: 'a1', symbol: 'BTC', assetClass: 'Crypto' }] } } } });
    const { app } = setup({ backends });
    const c = await connect(app);
    const t = c.token.access_token;
    const { result } = await rpc(app, t, 'tools/list');
    const names = result.tools.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['investment_update_asset', 'investment_holdings', 'finance_add_debt', 'finance_update_recurring', 'finance_taxes', 'market_rates', 'market_quote', 'tax_reference']));
    await callTool(app, t, 'investment_update_asset', { assetId: 'a1', descriptionEn: 'Bitcoin', addReferences: [{ label: 'Whitepaper', url: 'https://bitcoin.org/bitcoin.pdf' }] });
    expect(backends.docs.get('investment/shared').data['investment-assets']).toEqual({ version: 1, state: { assets: [{ id: 'a1', symbol: 'BTC', assetClass: 'Crypto', descriptionEn: 'Bitcoin', references: [{ label: 'Whitepaper', url: 'https://bitcoin.org/bitcoin.pdf' }] }] } });
    expect((await callTool(app, t, 'market_rates')).json.rates.selicTarget.latest.value).toBe(14.25);
    expect((await callTool(app, t, 'tax_reference', { topic: 'crypto' })).json.crypto.inBrazil).toMatch(/35,000/);
  });

  test('a card in another currency works end to end over MCP', async () => {
    const { app, backends } = setup();
    const t = (await connect(app)).token.access_token;
    const call = async (name, args) => {
      const r = await callTool(app, t, name, args);
      if (r.isError) throw new Error(r.content[0].text);
      return r.json;
    };
    await call('finance_set_category_plan', { limits: [{ categoryId: 'food', limitBRL: 100 }] });
    const { cardId } = (await call('finance_save_foreign_card', { name: 'Mono', startOwed: 1000, startDate: '2026-01-01', monthlyRatePercent: 3 })).added;
    const spend = await call('finance_add_foreign_card_movement', { kind: 'spend', amount: 80, name: 'Netflix', categoryId: 'food', forPerson: 'joyce' });
    expect(spend).toMatchObject({ added: { amountBRL: 10, brlFromTodaysRate: 0.125 }, now: { owed: 1080 } });
    expect(spend.categoryPlan).toMatchObject([{ limitBRL: 100, leftBRL: 90 }]);
    const topUp = await call('finance_add_foreign_card_movement', { kind: 'topUp', amount: 100 });
    await call('finance_update_foreign_card_movement', { movementId: spend.added.id, amount: 160 });
    const card = (await call('finance_foreign_cards')).cards[0];
    expect(card).toMatchObject({ cardId, owed: 1060, balanceBRL: -132.5 });
    expect(card.month.movements).toEqual(expect.arrayContaining([expect.objectContaining({ id: spend.added.id, amount: 160, amountBRL: 20, addedBy: 'joyce' })]));
    expect((await call('finance_reference')).foreignCards).toEqual([{ id: cardId, name: 'Mono', currency: 'UAH' }]);
    expect(JSON.stringify(await call('finance_entries', { search: 'Netflix' }))).toContain('"foreignCard":"Mono"');
    await call('finance_delete_entry', { entryId: spend.added.id });
    await call('finance_delete', { kind: 'foreign-card-top-up', id: topUp.added.id });
    await call('finance_delete', { kind: 'foreign-card', id: cardId });
    expect(backends.docs.get('finance/shared').data['finance-foreign-wallets']).toEqual({ version: 1, state: { wallets: [] } });
  });

  test('the signed-in person can act for another household member with forPerson', async () => {
    const backends = fakeBackends({ 'finance/shared': financeDoc(), 'goals/joyce': { 'goals-habits': { version: 1, state: { habits: [{ id: 'h1', name: 'Ler' }], logs: {} } } } });
    const { app } = setup({ backends });
    const c = await connect(app, { as: 'vadym' });
    const t = c.token.access_token;
    const { result } = await rpc(app, t, 'tools/list');
    const schema = (n) => result.tools.find((x) => x.name === n).inputSchema.properties;
    expect(schema('fitness_log_food')).toHaveProperty('forPerson');
    expect(schema('goals_roadmap')).toHaveProperty('forPerson');
    expect(schema('finance_add_spending')).toHaveProperty('forPerson');
    expect(schema('finance_budget') || {}).not.toHaveProperty('forPerson');
    await callTool(app, t, 'fitness_log_food', { forPerson: 'joyce', name: 'Salada', meal: 'lunch', calories: 300, date: '2026-12-20' });
    expect(backends.docs.get('fitness/joyce')).toBeTruthy();
    expect(backends.docs.get('fitness/vadym')).toBeUndefined();
    await callTool(app, t, 'goals_set_habit', { forPerson: 'joyce', habitId: 'h1', date: '2026-12-20', status: 'success' });
    expect(JSON.stringify(backends.docs.get('goals/joyce').data)).toContain('2026-12-20');
    expect((await callTool(app, t, 'goals_habits', { forPerson: 'joyce' })).json).not.toHaveProperty('error');
    await callTool(app, t, 'finance_add_spending', { forPerson: 'joyce', name: 'Café', amountBRL: 5, categoryId: 'food' });
    expect(backends.docs.get('finance/shared').data['finance-entries'].state.entries.at(-1).addedBy).toBe('joyce');
    const bad = await rpc(app, t, 'tools/call', { name: 'goals_habits', arguments: { forPerson: 'someone' } });
    expect(JSON.stringify(bad)).toMatch(/error|invalid/i);
  });

  test('money sent to a wallet is added by whoever sent it, not by the wallet\'s owner', async () => {
    const { app, backends } = setup();
    const c = await connect(app);
    await callTool(app, c.token.access_token, 'finance_send_to_wallet', { person: 'joyce', amountBRL: 100 });
    expect(backends.docs.get('finance/shared').data['finance-entries'].state.entries.at(-1)).toMatchObject({ walletTransferTo: 'joyce', addedBy: 'vadym' });
    const back = await callTool(app, c.token.access_token, 'finance_return_from_wallet', { person: 'joyce', amountBRL: 40 });
    expect(back.json).toMatchObject({ returned: { from: 'joyce', amountBRL: 40 }, balanceBRL: 60 });
    expect(backends.docs.get('finance/shared').data['finance-entries'].state.entries.at(-1)).toMatchObject({ walletTransferTo: 'joyce', actualAmount: -4000 });
  });

  test('a salary receipt also reaches Investments; if that fails the receipt is still reported saved', async () => {
    const { app, backends } = setup();
    const c = await connect(app);
    const ok = await callTool(app, c.token.access_token, 'finance_add_salary_receipt', { amountBRL: 5000, amountUSD: 1000, toInvestments: true });
    expect(ok.json.investments.added).toBe(true);
    const update = backends.updateDoc;
    backends.updateDoc = (p, appName, ...rest) => {
      if (appName === 'investment') throw Object.assign(new Error('down'), { status: 503 });
      return update(p, appName, ...rest);
    };
    const half = await callTool(app, c.token.access_token, 'finance_add_salary_receipt', { amountBRL: 1, amountUSD: 1, toInvestments: true });
    expect(half.json).toMatchObject({ investments: { added: false } });
    expect(half.json.added).toBeTruthy();
  });

  test('events: a found one is saved whole, a saved one only changes status, unknown ids are refused', async () => {
    const { app, backends } = setup();
    const c = await connect(app);
    const t = (name, args) => callTool(app, c.token.access_token, name, args);
    await t('events_set_status', { id: 'e1', status: 'going' });
    await t('events_set_status', { id: 's1', status: 'dismissed', reason: 'too_far' });
    expect(backends.calls.events).toEqual([
      { method: 'POST', path: '/api/my-events', body: expect.objectContaining({ id: 'e1', title: 'Jazz', status: 'going' }) },
      { method: 'PATCH', path: '/api/my-events/s1/status', body: { status: 'dismissed', reason: 'too_far' } },
    ]);
    expect((await t('events_set_status', { id: 'zz', status: 'going' })).isError).toBe(true);
    expect((await t('events_remove', { id: 'e1' })).isError).toBe(true);
    // Nothing the connector can do starts Event Scout's paid research.
    expect(backends.calls.events.some((x) => /research|reflect/.test(x.path))).toBe(false);
  });

  test('every tool that only reads says so, and a read-only connection has no other', async () => {
    const { app } = setup();
    const readOnly = await connect(app, { write: false });
    const tools = (await rpc(app, readOnly.token.access_token, 'tools/list')).result.tools;
    expect(tools.every((x) => x.annotations.readOnlyHint)).toBe(true);
    expect(tools.map((x) => x.name)).toEqual(expect.arrayContaining(['finance_month', 'finance_wallet', 'finance_cards', 'finance_shopping', 'finance_garage', 'events_profile']));
    const full = await connect(app);
    const all = (await rpc(app, full.token.access_token, 'tools/list')).result.tools;
    expect(all.filter((x) => /_delete|_remove|_move_category|_convert/.test(x.name)).every((x) => x.annotations.destructiveHint)).toBe(true);
  });

  test('fitness_set_plan writes the plan and the targets into the person\'s fitness document', async () => {
    const backends = fakeBackends({});
    const { app } = setup({ backends });
    const c = await connect(app);
    await callTool(app, c.token.access_token, 'fitness_set_plan', { forPerson: 'joyce', text: '1800 kcal', calories: 1800, protein: 120, from: '2026-12-21' });
    const data = backends.docs.get('fitness/joyce').data;
    expect(data['fitness-goals'].state.plan).toMatchObject({ text: '1800 kcal', by: 'chatgpt', calories: 1800 });
    expect(data['fitness-body'].state.goalTargets[0]).toMatchObject({ date: '2026-12-21', calorieGoal: 1800, proteinGoal: 120 });
    const prof = (await callTool(app, c.token.access_token, 'fitness_profile', { forPerson: 'joyce' })).json;
    expect(prof.plan.text).toBe('1800 kcal');
  });

  test('saude_overview leaves settings out; events_list leaves dismissed ones out', async () => {
    const { app } = setup();
    const c = await connect(app);
    expect((await callTool(app, c.token.access_token, 'saude_overview')).json).toEqual({ medicines: [{ id: 'm1', name: 'Dipirona' }] });
    const ev = (await callTool(app, c.token.access_token, 'events_list')).json;
    expect(ev.saved.map((e) => e.id)).toEqual(['s1']);
    expect(ev.found[0]).not.toHaveProperty('image');
  });

  test('a token for someone no longer in ORBIT_PEOPLE is refused', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    const app1 = createApp({ publicUrl: 'http://localhost:8751', dataDir, people, backends: fakeBackends() });
    const c = await connect(app1, { as: 'joyce' });
    const app2 = createApp({ publicUrl: 'http://localhost:8751', dataDir, people: [people[0]], backends: fakeBackends() });
    const res = await rpc(app2, c.token.access_token, 'tools/list');
    expect(res.status).toBe(403);
  });
});
