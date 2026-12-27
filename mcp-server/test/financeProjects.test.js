// Big plans: the document changes, the sums, and files coming in through every door.
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const pr = require('../financeProjects');
const { createApp } = require('../server');
const { parsePeople } = require('../people');
const { createTickets } = require('../uploadTickets');
const { isPublicAddress, checkUrl } = require('../fetchFile');
const { fakeBackends, connect, rpc, callTool } = require('./helpers');

const ctx = { date: '2027-03-10', by: 'vadym' };
const house = {
  name: 'House', budgetBRL: 200000, reservePct: 10,
  sources: [{ name: 'Savings', amountBRL: 150000 }],
  stages: [
    { name: 'Land', start: '2027-01', end: '2027-02', status: 'done', costs: [{ name: 'Plot', estimateBRL: 100000, month: '2027-01', place: 'Seller', sourceName: 'savings' }] },
    { name: 'Foundation', start: '2027-03', end: '2027-05', costs: [{ name: 'Concrete', estimateBRL: 30000 }], lists: [{ name: 'To do', items: [{ text: 'Permit', due: '2027-03-20' }, { text: 'Engineer' }] }] },
  ],
};
function created() {
  const d = {};
  pr.saveProject(d, house, ctx);
  return [d, d['finance-projects'].state.projects[0]];
}

describe('document changes', () => {
  test('a whole plan is created at once, in centavos, with sources matched by name', () => {
    const [d, p] = created();
    expect(d['finance-projects'].version).toBe(1);
    expect(p).toMatchObject({ name: 'House', budget: 20000000, createdAt: '2027-03-10' });
    expect(p.sources).toHaveLength(1);
    expect(p.stages[0].costs[0]).toMatchObject({ estimate: 10000000, sourceId: p.sources[0].id, payments: [] });
    expect(p.stages[1]).toMatchObject({ status: 'planned', notes: [], links: [], files: [] });
  });

  test('payments add up, and the money per month spreads what has no month', () => {
    const [d, p] = created();
    const costId = p.stages[0].costs[0].id;
    pr.payCost(d, { projectId: p.id, costId, amountBRL: 60000, date: '2027-01-15' }, ctx);
    const r = pr.payCost(d, { projectId: p.id, costId, amountBRL: 35000, date: '2027-02-15', settled: true }, ctx);
    expect(r.cost).toMatchObject({ paidBRL: 95000, stillToPayBRL: 0, forecastBRL: 95000 });
    expect(r.planMoney).toMatchObject({ forecastBRL: 125000, reserveBRL: 3000, totalBRL: 128000, leftBRL: 72000 });
    const { plan } = pr.projectsView(d, { projectId: p.id }, '2027-04');
    expect(plan.byMonth).toEqual([
      { month: '2027-01', paidBRL: 60000, toPayBRL: 0 },
      { month: '2027-02', paidBRL: 35000, toPayBRL: 0 },
      { month: '2027-04', paidBRL: 0, toPayBRL: 15000 },
      { month: '2027-05', paidBRL: 0, toPayBRL: 15000 },
    ]);
    expect(d['finance-entries']).toBeUndefined();
  });

  test('house parts are linked to stages, one by one, and a deleted stage drops out', () => {
    const [d, p] = created();
    const [land, base] = p.stages;
    expect(pr.projectsView(d, { projectId: p.id }, '2027-04').plan.house).toBeUndefined();
    pr.saveHouse(d, { projectId: p.id, parts: [{ part: 'walls', stageId: base.id }, { part: 'land', stageId: land.id }] });
    const r = pr.saveHouse(d, { projectId: p.id, parts: [{ part: 'roof', stageId: base.id }, { part: 'walls', stageId: null }] });
    expect(r.house).toEqual([
      { part: 'land', stageId: land.id, stage: 'Land', start: '2027-01', end: '2027-02', status: 'done' },
      { part: 'roof', stageId: base.id, stage: 'Foundation', start: '2027-03', end: '2027-05', status: 'planned' },
    ]);
    expect(p.house).toEqual([{ id: 'land', stageId: land.id }, { id: 'roof', stageId: base.id }]);
    expect(() => pr.saveHouse(d, { projectId: p.id, parts: [{ part: 'roof', stageId: 'nope' }] })).toThrow(/no stage/);
    pr.deleteItem(d, { projectId: p.id, kind: 'stage', id: base.id });
    expect(pr.projectsView(d, { projectId: p.id }, '2027-04').plan.house.map((x) => x.part)).toEqual(['land']);
  });

  test('knows the same parts as the app', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../finance-tracker/src/types/projects.ts'), 'utf8');
    const list = src.match(/HOUSE_PARTS = \[([^\]]+)\]/)[1];
    expect([...list.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual(pr.HOUSE_PARTS);
  });

  test('refuses dates the wrong way round, half dates and unknown ids', () => {
    const [d, p] = created();
    const stage = (x) => () => pr.saveStage(d, { projectId: p.id, ...x }, ctx);
    expect(stage({ name: 'X', start: '2027-05', end: '2027-04' })).toThrow(/before it starts/);
    expect(stage({ stageId: p.stages[1].id, end: null })).toThrow(/both a start and an end/);
    expect(stage({ stageId: 'nope' })).toThrow(/no stage/);
    expect(pr.saveStage(d, { projectId: p.id, name: 'One month', start: '2027-06' }, ctx).stage).toMatchObject({ start: '2027-06', end: '2027-06' });
  });

  test('items are added to a list, ticked and unticked; links must be web addresses', () => {
    const [d, p] = created();
    const s = p.stages[1];
    pr.addContent(d, { projectId: p.id, stageId: s.id, lists: [{ listId: s.lists[0].id, items: [{ text: 'Soil test' }] }], links: [{ url: 'https://www.example.com/x' }] }, ctx);
    expect(s.lists[0].items.map((i) => i.text)).toEqual(['Permit', 'Engineer', 'Soil test']);
    expect(s.links[0].title).toBe('example.com');
    pr.updateItem(d, { projectId: p.id, kind: 'item', id: s.lists[0].items[0].id, done: true, due: null });
    expect(s.lists[0].items[0]).toEqual({ id: expect.any(String), text: 'Permit', done: true });
    expect(() => pr.addContent(d, { projectId: p.id, links: [{ url: 'javascript:alert(1)' }] }, ctx)).toThrow(/http/);
    expect(() => pr.updateItem(d, { projectId: p.id, kind: 'link', id: s.links[0].id, done: true })).toThrow(/has no done/);
  });

  test('deleting a source keeps the costs; deleting a stage gives up its files and the cover', () => {
    const [d, p] = created();
    pr.deleteItem(d, { projectId: p.id, kind: 'source', id: p.sources[0].id });
    expect(p.stages[0].costs[0]).not.toHaveProperty('sourceId');
    pr.addFiles(d, { projectId: p.id, stageId: p.stages[0].id }, [{ id: 'pic', name: 'a.png', mime: 'image/png', size: 1 }], ctx);
    pr.saveProject(d, { projectId: p.id, coverFileId: 'pic' }, ctx);
    expect(pr.deleteItem(d, { projectId: p.id, kind: 'stage', id: p.stages[0].id })).toEqual({ deleted: 'Land', fileIds: ['pic'] });
    expect(p.coverFileId).toBeUndefined();
    expect(p.stages).toHaveLength(1);
  });
});

describe('addresses a file may be downloaded from', () => {
  test.each(['127.0.0.1', '10.1.2.3', '172.30.0.10', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '2002:7f00:1::', 'x'])('%s is refused', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
  test('public ones pass; other schemes, logins and private literals do not', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('2606:4700::1111')).toBe(true);
    expect(checkUrl('https://example.com/a.png').hostname).toBe('example.com');
    for (const u of ['http://example.com/a', 'file:///etc/passwd', 'https://u:p@example.com', 'https://127.0.0.1/', 'https://[::1]/', 'https://2130706433/', 'nope']) expect(() => checkUrl(u)).toThrow();
  });
});

test('an upload ticket ends after its files or its time', () => {
  let time = 0;
  const tickets = createTickets({ now: () => time });
  const a = tickets.create({ projectId: 'p' });
  for (let i = 0; i < 10; i++) expect(tickets.use(a)).toMatchObject({ projectId: 'p' });
  expect(tickets.use(a)).toBeNull();
  const b = tickets.create({});
  time = 15 * 60_000;
  expect(tickets.valid(b)).toBeNull();
  expect(tickets.valid('guess')).toBeNull();
});

describe('through the server', () => {
  let app, backends, dataDir, token;
  beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-mcp-'));
    backends = fakeBackends({ 'finance/shared': {} });
    app = createApp({ publicUrl: 'http://localhost:8751', dataDir, people: parsePeople('vadym|Vadym P|vadym;joyce|Joyce P|joyce'), backends });
    token = (await connect(app)).token.access_token;
  });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const plan = () => backends.docs.get('finance/shared').data['finance-projects'].state.projects[0];

  test('the attach tool declares its files the way ChatGPT requires', async () => {
    const { result } = await rpc(app, token, 'tools/list');
    const attach = result.tools.find((x) => x.name === 'finance_project_attach_files');
    expect(attach._meta).toMatchObject({ 'openai/fileParams': ['files'] });
    const item = attach.inputSchema.properties.files.items;
    expect(Object.keys(item.properties).sort()).toEqual(['download_url', 'file_id', 'file_name', 'mime_type']);
    expect([...item.required].sort()).toEqual(['download_url', 'file_id']);
  });

  test('files from the chat, from a link and inline are attached; a bad one is reported', async () => {
    await callTool(app, token, 'finance_save_project', house);
    const png = Buffer.from('\x89PNG inline', 'latin1').toString('base64');
    const r = await callTool(app, token, 'finance_project_attach_files', {
      projectId: plan().id, stageId: plan().stages[1].id, caption: 'Site',
      files: [{ download_url: 'https://files.example.com/1', file_id: 'file_1', file_name: 'site.png' }],
      urls: ['https://example.com/pics/front%20view.png'],
      inline: [{ name: 'in.png', base64: png }, { name: 'bad.html', base64: Buffer.from('<html>').toString('base64') }],
    });
    expect(r.json.files.map((f) => f.name)).toEqual(['site.png', 'front view.png', 'in.png']);
    expect(r.json.failed).toEqual([{ name: 'bad.html', error: expect.stringContaining('only JPEG') }]);
    expect(plan().stages[1].files[0]).toMatchObject({ caption: 'Site', addedBy: 'vadym', mime: 'image/png' });

    const { result } = await rpc(app, token, 'tools/call', { name: 'finance_project_view_image', arguments: { projectId: plan().id, fileId: 'f3' } });
    expect(result.content[1]).toEqual({ type: 'image', data: png, mimeType: 'image/png' });

    await callTool(app, token, 'finance_delete_project_item', { projectId: plan().id, kind: 'file', id: 'f1' });
    expect(backends.files.has('f1')).toBe(false);
    expect(plan().stages[1].files).toHaveLength(2);
  });

  test('nothing is stored for a plan that does not exist', async () => {
    const r = await callTool(app, token, 'finance_project_attach_files', { projectId: 'nope', urls: ['https://example.com/a.png'] });
    expect(r.isError).toBe(true);
    expect(backends.files.size).toBe(0);
  });

  test('the upload address takes raw bytes without a login, and only with its ticket', async () => {
    await callTool(app, token, 'finance_save_project', house);
    const { json } = await callTool(app, token, 'finance_project_upload_link', { projectId: plan().id });
    const at = new URL(json.url).pathname;
    const ok = await request(app).post(`${at}?name=front.png&caption=Front`).set('Content-Type', 'image/png').send(Buffer.from('\x89PNG x', 'latin1'));
    expect(ok.status).toBe(201);
    expect(plan().files[0]).toMatchObject({ name: 'front.png', caption: 'Front', addedBy: 'vadym' });
    expect((await request(app).post(at).set('Content-Type', 'image/png').send(Buffer.from('<html>'))).status).toBe(415);
    expect((await request(app).post('/upload/guess').send('x')).status).toBe(403);
  });

  test('a read-only connection sees plans but no tool that changes them', async () => {
    const ro = (await connect(app, { write: false })).token.access_token;
    const names = (await rpc(app, ro, 'tools/list')).result.tools.map((x) => x.name).filter((n) => n.includes('project'));
    expect(names.sort()).toEqual(['finance_project_view_image', 'finance_projects']);
  });
});
